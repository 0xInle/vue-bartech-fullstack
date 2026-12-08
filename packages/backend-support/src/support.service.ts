import { createHash, randomUUID } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  InternalServerErrorException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DATABASE_CLIENT, Prisma, type PrismaClient } from "@indiebar/database";
import { OrganizationsService, TeamService } from "@indiebar/backend-organizations";
import { FILE_STORAGE, type FileStorage } from "@indiebar/backend-files";
import {
  CreatePublicSupportRequestDto,
  CreateInternalSupportMessageDto,
  CreateSupportMessageDto,
  CreateSupportRequestDto,
  SupportQueueQueryDto,
  SupportReasonDto,
  SupportStatusDto,
  UpdateSupportRequestDto,
} from "./support.dto.js";
import { SupportAccessService } from "./access/support-access.service.js";
import { EmailOutboxService } from "@indiebar/backend-identity";
import { Redis } from "ioredis";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";

export const SUPPORT_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const SUPPORT_FILE_MAX_COUNT = 5;
export const SUPPORT_REQUEST_MAX_BYTES = 30 * 1024 * 1024;
const SUPPORT_QUEUE_PAGE_SIZE = 10;
const SUPPORT_REQUEST_RETENTION_LIMIT = 100_000;
const SUPPORT_PUBLIC_REQUESTS_PER_IDENTITY_PER_HOUR = 30;
const SUPPORT_PUBLIC_REQUESTS_PER_IP_PER_HOUR = 300;
const SUPPORT_PUBLIC_REQUEST_RATE_WINDOW_SECONDS = 3600;
const SUPPORT_REDIS_COMMAND_TIMEOUT_MS = 2000;
const SUPPORT_REDIS_WARNING_COOLDOWN_MS = 60_000;
const DOWNLOAD_URL_TTL_SECONDS = 60;

export type SupportUploadFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer?: Buffer;
  path?: string;
};

@Injectable()
export class SupportService implements OnModuleDestroy {
  private readonly logger = new Logger(SupportService.name);
  private readonly redis: Redis;
  private lastPublicRateLimitWarningAt = 0;

  constructor(
    @Inject(DATABASE_CLIENT) private readonly database: PrismaClient,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly organizations: OrganizationsService,
    private readonly team: TeamService,
    private readonly access: SupportAccessService,
    private readonly emailOutbox: EmailOutboxService,
    private readonly config: ConfigService,
  ) {
    this.redis = new Redis(config.getOrThrow<string>("REDIS_URL"), {
      connectTimeout: SUPPORT_REDIS_COMMAND_TIMEOUT_MS,
      commandTimeout: SUPPORT_REDIS_COMMAND_TIMEOUT_MS,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit();
  }

  private async nextPublicNumber(transaction: Prisma.TransactionClient): Promise<string> {
    const [result] = await transaction.$queryRaw<{ value: bigint }[]>`
      SELECT nextval('support_request_public_number_seq') AS value
    `;
    return result.value.toString().padStart(10, "0");
  }

  async createPublic(input: CreatePublicSupportRequestDto, files: SupportUploadFile[] = []) {
    const message = input.message.trim();
    if (!message) throw new BadRequestException("Напишите сообщение для поддержки");
    const contactEmail = normalizeEmail(input.contactEmail);
    if (!isEmail(contactEmail))
      throw new BadRequestException("Укажите корректный адрес для ответа");
    const claimedAccountEmail = input.claimedAccountEmail
      ? normalizeEmail(input.claimedAccountEmail)
      : null;
    if (claimedAccountEmail && !isEmail(claimedAccountEmail)) {
      throw new BadRequestException("Проверьте адрес аккаунта");
    }
    const { attachments, uploadedObjectKeys } = await this.stageAttachments(files);
    try {
      await this.database.$transaction(async (transaction) => {
        const now = new Date();
        const publicNumber = await this.nextPublicNumber(transaction);
        const created = await transaction.supportRequest.create({
          data: {
            id: randomUUID(),
            publicNumber,
            source: "PUBLIC",
            contactEmail,
            claimedAccountEmail,
            reason: toDatabaseReason(input.reason),
            message,
            createdAt: now,
            customerUnreadAt: now,
          },
        });
        const firstMessageId = randomUUID();
        await transaction.supportMessage.create({
          data: {
            id: firstMessageId,
            requestId: created.id,
            authorType: "CUSTOMER",
            authorEmail: contactEmail,
            body: message,
            createdAt: now,
          },
        });
        if (attachments.length) {
          await transaction.supportAttachment.createMany({
            data: attachments.map((attachment) => ({
              id: attachment.id,
              requestId: created.id,
              messageId: firstMessageId,
              originalName: attachment.originalName,
              contentType: attachment.contentType,
              sizeBytes: BigInt(attachment.file.size),
              objectKey: attachment.objectKey,
            })),
          });
          await transaction.supportAttachmentOutbox.createMany({
            data: attachments.map(({ id }) => ({ attachmentId: id })),
          });
        }
        await transaction.auditEvent.create({
          data: {
            eventType: "support.public_request_created",
            actorType: "SYSTEM",
            entityType: "SUPPORT_REQUEST",
            entityId: created.id,
            metadata: { reason: created.reason, source: created.source },
          },
        });
        await this.emailOutbox.enqueue(transaction, "support.public_request_received", {
          to: contactEmail,
          subject: `Обращение ${created.publicNumber} принято`,
          text: `Мы получили ваше обращение ${created.publicNumber}. Специалист ответит на это письмо.`,
          replyTo: this.replyAddress(created.id),
        });
        await this.emailOutbox.enqueue(transaction, "support.request_created", {
          to: await this.supportAgentEmail(transaction),
          subject: `Новое обращение ${created.publicNumber}`,
          text: `${created.publicNumber}: ${reasonLabel(created.reason)}\n\n${message}`,
        });
      });
      await this.enforceRequestLimit().catch((error: unknown) =>
        this.logger.error(
          { errorType: error instanceof Error ? error.constructor.name : "UnknownError" },
          "Не удалось ограничить очередь обращений",
        ),
      );
      return { accepted: true };
    } catch (error) {
      await this.scheduleObjectDeletion(uploadedObjectKeys);
      throw error;
    }
  }

  async checkPublicRequestIpRateLimit(clientIp: string): Promise<void> {
    const bucket = createHash("sha256").update(clientIp).digest("hex");
    const attempts = await this.incrementPublicRateLimit(`indiebar:support:public:ip:${bucket}`);
    if (attempts !== undefined && attempts > SUPPORT_PUBLIC_REQUESTS_PER_IP_PER_HOUR) {
      throw new HttpException(
        "Не удалось принять обращение. Попробуйте позже.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async checkPublicRequestIdentityRateLimit(clientIp: string, contactEmail: string): Promise<void> {
    const identityBucket = createHash("sha256")
      .update(`${clientIp}\u0000${normalizeEmail(contactEmail)}`)
      .digest("hex");
    const attempts = await this.incrementPublicRateLimit(
      `indiebar:support:public:identity:${identityBucket}`,
    );
    if (attempts !== undefined && attempts > SUPPORT_PUBLIC_REQUESTS_PER_IDENTITY_PER_HOUR) {
      throw new HttpException(
        "Не удалось принять обращение. Попробуйте позже.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async incrementPublicRateLimit(key: string): Promise<number | undefined> {
    if (this.redis.status !== "ready") {
      this.logPublicRateLimitUnavailable("RedisNotReady");
      return undefined;
    }

    try {
      return (await this.redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
        1,
        key,
        SUPPORT_PUBLIC_REQUEST_RATE_WINDOW_SECONDS,
      )) as number;
    } catch (error) {
      if (!isRedisUnavailableError(error)) throw error;
      this.logPublicRateLimitUnavailable(error instanceof Error ? error.name : "UnknownRedisError");
      return undefined;
    }
  }

  private logPublicRateLimitUnavailable(errorType: string): void {
    const now = Date.now();
    if (now - this.lastPublicRateLimitWarningAt < SUPPORT_REDIS_WARNING_COOLDOWN_MS) return;
    this.lastPublicRateLimitWarningAt = now;
    this.logger.warn(
      { errorType, redisStatus: this.redis.status },
      "Redis недоступен: публичная форма пропущена без проверки частоты",
    );
  }

  async enforceRequestLimit(): Promise<void> {
    await this.database.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('indiebar.support.request-retention'))`;
      const requestCount = await transaction.supportRequest.count();
      const overflow = requestCount - SUPPORT_REQUEST_RETENTION_LIMIT;
      if (overflow <= 0) return;

      const oldest = await transaction.supportRequest.findMany({
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: overflow,
        select: { id: true },
      });
      const requestIds = oldest.map(({ id }) => id);
      await transaction.$queryRaw`SELECT "id" FROM "support_requests" WHERE "id" IN (${Prisma.join(requestIds)}) FOR UPDATE`;
      const requests = await transaction.supportRequest.findMany({
        where: { id: { in: requestIds } },
        select: {
          id: true,
          attachments: { select: { objectKey: true } },
          accessGrants: { select: { id: true, revokedAt: true, expiresAt: true } },
        },
      });
      const now = new Date();
      const grantIds = requests.flatMap(({ accessGrants }) =>
        accessGrants
          .filter((grant) => grant.revokedAt === null && grant.expiresAt > now)
          .map(({ id }) => id),
      );
      if (grantIds.length) {
        await transaction.supportAccessGrant.updateMany({
          where: { id: { in: grantIds }, revokedAt: null },
          data: { revokedAt: now, revocationReason: "REQUEST_RETENTION" },
        });
        await transaction.serviceSession.updateMany({
          where: { grantId: { in: grantIds }, endedAt: null },
          data: { endedAt: now, endReason: "SUPPORT_REQUEST_RETENTION" },
        });
      }
      const objectKeys = requests.flatMap(({ attachments }) =>
        attachments.map(({ objectKey }) => objectKey),
      );
      if (objectKeys.length) {
        await transaction.supportRequestRetentionOutbox.createMany({
          data: objectKeys.map((objectKey) => ({ objectKey })),
          skipDuplicates: true,
        });
      }
      await transaction.supportRequest.deleteMany({ where: { id: { in: requestIds } } });
    });
  }

  async create(
    authorUserId: string,
    input: CreateSupportRequestDto,
    files: SupportUploadFile[] = [],
  ) {
    const reason = toDatabaseReason(input.reason);
    const context = await this.resolveContext(authorUserId, input.companyId, input.venueId);
    const technicalContext: Record<string, string> = {};
    const browser = normalizeText(input.browser, 200);
    const errorId = normalizeErrorId(input.errorId);
    if (browser) technicalContext.browser = browser;
    if (errorId) technicalContext.errorId = errorId;

    const message = input.message.trim();
    if (!message) throw new BadRequestException("Напишите сообщение для поддержки");
    if (message.length > 1000)
      throw new BadRequestException("Сообщение не должно превышать 1000 символов");

    const { attachments, uploadedObjectKeys } = await this.stageAttachments(files);

    try {
      const created = await this.database.$transaction(async (transaction) => {
        const now = new Date();
        const account = await transaction.user.findUniqueOrThrow({
          where: { id: authorUserId },
          select: { email: true },
        });
        const publicNumber = await this.nextPublicNumber(transaction);
        const request = await transaction.supportRequest.create({
          data: {
            authorUserId,
            publicNumber,
            contactEmail: normalizeEmail(account.email),
            customerUnreadAt: now,
            companyId: context.companyId,
            venueId: context.venueId,
            reason,
            message,
            technicalContext: Object.keys(technicalContext).length
              ? (technicalContext as Prisma.InputJsonObject)
              : undefined,
          },
        });
        const firstMessageId = randomUUID();
        await transaction.supportMessage.create({
          data: {
            id: firstMessageId,
            requestId: request.id,
            authorType: "CUSTOMER",
            authorUserId,
            authorEmail: normalizeEmail(account.email),
            body: message,
            createdAt: now,
          },
        });
        if (attachments.length) {
          await transaction.supportAttachment.createMany({
            data: attachments.map((attachment) => ({
              id: attachment.id,
              requestId: request.id,
              messageId: firstMessageId,
              uploadedByUserId: authorUserId,
              originalName: attachment.originalName,
              contentType: attachment.contentType,
              sizeBytes: BigInt(attachment.file.size),
              objectKey: attachment.objectKey,
            })),
          });
          await transaction.supportAttachmentOutbox.createMany({
            data: attachments.map(({ id }) => ({ attachmentId: id })),
          });
        }
        const created = await transaction.supportRequest.findUniqueOrThrow({
          where: { id: request.id },
          include: { attachments: true },
        });
        await transaction.auditEvent.create({
          data: {
            eventType: "support.request_created",
            actorType: "USER",
            actorId: authorUserId,
            companyId: context.companyId,
            venueId: context.venueId,
            entityType: "SUPPORT_REQUEST",
            entityId: request.id,
            metadata: { reason },
          },
        });
        await this.emailOutbox.enqueue(transaction, "support.request_created", {
          to: await this.supportAgentEmail(transaction),
          subject: `Новое обращение ${request.publicNumber}`,
          text: `${request.publicNumber}: ${reasonLabel(request.reason)}\n\n${message}\n\nОт: ${account.email}`,
        });
        return created;
      });
      await this.enforceRequestLimit().catch((error: unknown) =>
        this.logger.error(
          { errorType: error instanceof Error ? error.constructor.name : "UnknownError" },
          "Не удалось ограничить очередь обращений",
        ),
      );
      return serializeRequest(created);
    } catch (error) {
      await this.scheduleObjectDeletion(uploadedObjectKeys);
      throw error;
    }
  }

  async listMine(authorUserId: string) {
    const requests = await this.database.supportRequest.findMany({
      where: { authorUserId },
      orderBy: { createdAt: "desc" },
      include: { attachments: true },
    });
    return requests.map(serializeRequest);
  }

  async getMine(authorUserId: string, requestId: string) {
    const request = await this.database.supportRequest.findFirst({
      where: { id: requestId, authorUserId },
      include: { attachments: true },
    });
    if (!request) throw new NotFoundException("Обращение не найдено");
    return serializeRequest(request);
  }

  async getMessages(requestId: string, requester: { userId?: string; internal?: boolean }) {
    const request = await this.database.supportRequest.findFirst({
      where: {
        id: requestId,
        ...(requester.internal ? {} : { authorUserId: requester.userId }),
      },
      select: { id: true },
    });
    if (!request) throw new NotFoundException("Обращение не найдено");
    const messages = await this.database.supportMessage.findMany({
      where: { requestId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: {
        authorUser: { select: { email: true, profile: { select: { fullName: true } } } },
        attachments: true,
        accessGrant: {
          include: { company: { select: { name: true } }, venue: { select: { name: true } } },
        },
      },
    });
    return messages.map(serializeSupportMessage);
  }

  async createCustomerMessage(
    authorUserId: string,
    requestId: string,
    input: CreateSupportMessageDto,
    files: SupportUploadFile[] = [],
  ) {
    const message = input.message?.trim() ?? "";
    if (message.length > 1000 || (!message && !files.length)) {
      throw new BadRequestException("Напишите сообщение или прикрепите файл");
    }
    const initial = await this.database.supportRequest.findFirst({
      where: { id: requestId, authorUserId },
      select: { status: true },
    });
    if (!initial) throw new NotFoundException("Обращение не найдено");
    if (initial.status === "CLOSED") throw new BadRequestException("Обращение закрыто");
    await this.assertRequestAttachmentCapacity(requestId, files);

    const { attachments, uploadedObjectKeys } = await this.stageAttachments(files);
    try {
      const created = await this.database.$transaction(async (transaction) => {
        const now = new Date();
        await transaction.$queryRaw`SELECT "id" FROM "support_requests" WHERE "id" = ${requestId}::uuid FOR UPDATE`;
        const request = await transaction.supportRequest.findFirst({
          where: { id: requestId, authorUserId },
          select: { id: true, status: true, publicNumber: true },
        });
        if (!request) throw new NotFoundException("Обращение не найдено");
        if (request.status === "CLOSED") throw new BadRequestException("Обращение закрыто");
        const currentCount = await transaction.supportAttachment.count({ where: { requestId } });
        const currentBytes = await transaction.supportAttachment.aggregate({
          where: { requestId },
          _sum: { sizeBytes: true },
        });
        assertAttachmentCapacity(
          currentCount,
          currentBytes._sum.sizeBytes ?? 0n,
          attachments.map(({ file }) => file.size),
        );
        const account = await transaction.user.findUniqueOrThrow({
          where: { id: authorUserId },
          select: { email: true },
        });
        const createdMessage = await transaction.supportMessage.create({
          data: {
            requestId,
            authorType: "CUSTOMER",
            authorUserId,
            authorEmail: normalizeEmail(account.email),
            body: message,
            createdAt: now,
            attachments: {
              create: attachments.map((attachment) => ({
                requestId,
                uploadedByUserId: authorUserId,
                originalName: attachment.originalName,
                contentType: attachment.contentType,
                sizeBytes: BigInt(attachment.file.size),
                objectKey: attachment.objectKey,
                outbox: { create: {} },
              })),
            },
          },
          include: {
            authorUser: { select: { email: true, profile: { select: { fullName: true } } } },
            attachments: true,
            accessGrant: {
              include: { company: { select: { name: true } }, venue: { select: { name: true } } },
            },
          },
        });
        await transaction.supportRequest.update({
          where: { id: requestId },
          data: {
            status: request.status === "WAITING_ON_CUSTOMER" ? "IN_PROGRESS" : request.status,
            customerUnreadAt: now,
            updatedAt: now,
          },
        });
        await this.emailOutbox.enqueue(transaction, "support.customer_reply_received", {
          to: await this.supportAgentEmail(transaction),
          subject: `Ответ по обращению ${request.publicNumber}`,
          text: `${request.publicNumber}: новый ответ от ${account.email}\n\n${message}`,
        });
        return createdMessage;
      });
      return serializeSupportMessage(created);
    } catch (error) {
      await this.scheduleObjectDeletion(uploadedObjectKeys);
      throw error;
    }
  }

  async createInternalMessage(
    internalUserId: string,
    requestId: string,
    input: CreateInternalSupportMessageDto,
    files: SupportUploadFile[] = [],
  ) {
    const body = input.message.trim();
    if (!body) throw new BadRequestException("Введите сообщение");
    if (input.requestAccess && files.length) {
      throw new BadRequestException("Нельзя приложить файл к запросу временного доступа");
    }
    const { attachments, uploadedObjectKeys } = await this.stageAttachments(files);
    try {
      const created = await this.database.$transaction(async (transaction) => {
        await transaction.$queryRaw`SELECT "id" FROM "support_requests" WHERE "id" = ${requestId}::uuid FOR UPDATE`;
        const request = await transaction.supportRequest.findUnique({
          where: { id: requestId },
          select: {
            id: true,
            status: true,
            reason: true,
            companyId: true,
            venueId: true,
            publicNumber: true,
            authorUserId: true,
            contactEmail: true,
          },
        });
        if (!request) throw new NotFoundException("Обращение не найдено");
        if (request.status === "CLOSED") throw new BadRequestException("Обращение закрыто");
        const aggregate = await transaction.supportAttachment.aggregate({
          where: { requestId },
          _count: true,
          _sum: { sizeBytes: true },
        });
        assertAttachmentCapacity(
          aggregate._count,
          aggregate._sum.sizeBytes ?? 0n,
          attachments.map(({ file }) => file.size),
        );
        if (input.requestAccess) await this.access.assertCanRequestAccess(transaction, requestId);
        const created = await transaction.supportMessage.create({
          data: {
            requestId,
            authorType: "INTERNAL",
            authorInternalUserId: internalUserId,
            kind: input.requestAccess ? "ACCESS_REQUEST" : "TEXT",
            body,
            attachments: {
              create: attachments.map((attachment) => ({
                requestId,
                originalName: attachment.originalName,
                contentType: attachment.contentType,
                sizeBytes: BigInt(attachment.file.size),
                objectKey: attachment.objectKey,
                outbox: { create: {} },
              })),
            },
          },
          include: {
            authorUser: { select: { email: true, profile: { select: { fullName: true } } } },
            attachments: true,
            accessGrant: {
              include: { company: { select: { name: true } }, venue: { select: { name: true } } },
            },
          },
        });
        await transaction.supportRequest.update({
          where: { id: requestId },
          data: { status: "WAITING_ON_CUSTOMER", updatedAt: new Date() },
        });
        const recipient =
          request.contactEmail ??
          (
            await transaction.user.findUniqueOrThrow({
              where: { id: request.authorUserId! },
              select: { email: true },
            })
          ).email;
        await this.emailOutbox.enqueue(transaction, "support.internal_reply", {
          to: recipient,
          subject: `Ответ по обращению ${request.publicNumber}`,
          text: `${body}\n\n— Техподдержка IndieBar`,
          replyTo: this.replyAddress(requestId),
        });
        await transaction.internalAuditEvent.create({
          data: {
            eventType: input.requestAccess ? "support.access_requested" : "support.message_sent",
            actorType: "INTERNAL_USER",
            actorId: internalUserId,
            internalUserId,
            metadata: { requestId, messageId: created.id },
          },
        });
        return created;
      });
      return serializeSupportMessage(created);
    } catch (error) {
      await this.scheduleObjectDeletion(uploadedObjectKeys);
      throw error;
    }
  }

  async recoverVenueAccess(
    internalUserId: string,
    input: {
      requestId: string;
      companyId: string;
      venueId: string;
      userId: string;
      reason: string;
    },
  ) {
    if (input.reason.trim().length < 10 || input.reason.trim().length > 1000) {
      throw new BadRequestException("Укажите основание длиной от 10 до 1000 символов");
    }
    return this.database.$transaction(async (transaction) => {
      const request = await transaction.supportRequest.findFirst({
        where: {
          id: input.requestId,
          source: "APP",
          authorUserId: input.userId,
          companyId: input.companyId,
          venueId: input.venueId,
          status: { not: "CLOSED" },
        },
        select: { id: true },
      });
      if (!request) throw new NotFoundException("Подтверждённое обращение не найдено");
      const previousManagers = await transaction.venueMembership.findMany({
        where: {
          companyId: input.companyId,
          venueId: input.venueId,
          role: "BAR_MANAGER",
          endedOn: null,
          userId: { not: input.userId },
        },
        select: { user: { select: { email: true } } },
      });
      const target = await transaction.user.findUnique({
        where: { id: input.userId },
        select: { email: true },
      });
      if (!target) throw new NotFoundException("Действующий сотрудник не найден");
      const result = await this.team.recoverVenueManagement(transaction, {
        ...input,
        internalUserId,
        reason: input.reason.trim(),
      });
      if (result.alreadyAssigned) return { accepted: true, alreadyAssigned: true };
      await transaction.auditEvent.create({
        data: {
          eventType: "venue.management_recovered",
          actorType: "INTERNAL_USER",
          internalUserId,
          companyId: input.companyId,
          venueId: input.venueId,
          entityType: "venue_membership",
          entityId: result.membershipId,
          metadata: { requestId: input.requestId, subjectUserId: input.userId },
        },
      });
      await transaction.internalAuditEvent.create({
        data: {
          eventType: "venue.management_recovered",
          actorType: "INTERNAL_USER",
          actorId: internalUserId,
          internalUserId,
          companyId: input.companyId,
          venueId: input.venueId,
          metadata: {
            requestId: input.requestId,
            subjectUserId: input.userId,
            reason: input.reason.trim(),
          },
        },
      });
      await this.emailOutbox.enqueue(transaction, "support.venue_management_recovered", {
        to: target.email,
        subject: "Назначена роль бар-менеджера",
        text: "По вашему обращению вам назначена роль бар-менеджера. Права других управляющих не изменены.",
      });
      for (const manager of previousManagers) {
        await this.emailOutbox.enqueue(transaction, "support.venue_management_recovered", {
          to: manager.user.email,
          subject: "В заведении назначен бар-менеджер",
          text: "По обращению действующего сотрудника в заведении назначен ещё один бар-менеджер. Ваши права не изменены.",
        });
      }
      return { accepted: true, alreadyAssigned: false };
    });
  }

  async receiveEmailReply(input: {
    requestId: string;
    senderAddress: string;
    externalMessageKey: string;
    body: string;
    files: SupportUploadFile[];
  }): Promise<boolean> {
    if (
      await this.database.supportEmailReceipt.findUnique({
        where: { externalMessageKey: input.externalMessageKey },
      })
    ) {
      return false;
    }
    const request = await this.database.supportRequest.findUnique({
      where: { id: input.requestId },
      select: { id: true, status: true, authorUserId: true, contactEmail: true },
    });
    if (!request || request.status === "CLOSED") return false;
    const expectedAddress =
      request.contactEmail ??
      (request.authorUserId
        ? (
            await this.database.user.findUnique({
              where: { id: request.authorUserId },
              select: { email: true },
            })
          )?.email
        : null);
    if (
      !expectedAddress ||
      normalizeEmail(expectedAddress) !== normalizeEmail(input.senderAddress)
    ) {
      return false;
    }
    const body = input.body.trim();
    if (body.length > 1000 || (!body && !input.files.length)) return false;
    const existing = await this.database.supportAttachment.aggregate({
      where: { requestId: request.id },
      _count: true,
      _sum: { sizeBytes: true },
    });
    if (
      !hasAttachmentCapacity(
        existing._count,
        existing._sum.sizeBytes ?? 0n,
        input.files.map(({ size }) => size),
      )
    )
      return false;

    const { attachments, uploadedObjectKeys } = await this.stageAttachments(input.files);
    try {
      const accepted = await this.database.$transaction(async (transaction) => {
        await transaction.$queryRaw`SELECT "id" FROM "support_requests" WHERE "id" = ${request.id}::uuid FOR UPDATE`;
        if (
          await transaction.supportEmailReceipt.findUnique({
            where: { externalMessageKey: input.externalMessageKey },
          })
        ) {
          return false;
        }
        const current = await transaction.supportRequest.findUnique({
          where: { id: request.id },
          select: { status: true, authorUserId: true, contactEmail: true, publicNumber: true },
        });
        if (!current || current.status === "CLOSED") return false;
        const currentAddress =
          current.contactEmail ??
          (current.authorUserId
            ? (
                await transaction.user.findUnique({
                  where: { id: current.authorUserId },
                  select: { email: true },
                })
              )?.email
            : null);
        if (
          !currentAddress ||
          normalizeEmail(currentAddress) !== normalizeEmail(input.senderAddress)
        ) {
          return false;
        }
        const aggregate = await transaction.supportAttachment.aggregate({
          where: { requestId: request.id },
          _count: true,
          _sum: { sizeBytes: true },
        });
        if (
          !hasAttachmentCapacity(
            aggregate._count,
            aggregate._sum.sizeBytes ?? 0n,
            attachments.map(({ file }) => file.size),
          )
        )
          return false;
        const now = new Date();
        const message = await transaction.supportMessage.create({
          data: {
            requestId: request.id,
            authorType: "CUSTOMER",
            authorUserId: current.authorUserId,
            authorEmail: normalizeEmail(input.senderAddress),
            body,
            createdAt: now,
          },
        });
        if (attachments.length) {
          await transaction.supportAttachment.createMany({
            data: attachments.map((attachment) => ({
              id: attachment.id,
              requestId: request.id,
              messageId: message.id,
              originalName: attachment.originalName,
              contentType: attachment.contentType,
              sizeBytes: BigInt(attachment.file.size),
              objectKey: attachment.objectKey,
            })),
          });
          await transaction.supportAttachmentOutbox.createMany({
            data: attachments.map(({ id }) => ({ attachmentId: id })),
          });
        }
        await transaction.supportEmailReceipt.create({
          data: {
            externalMessageKey: input.externalMessageKey,
            requestId: request.id,
            status: "PROCESSED",
          },
        });
        await transaction.supportRequest.update({
          where: { id: request.id },
          data: {
            status: current.status === "WAITING_ON_CUSTOMER" ? "IN_PROGRESS" : current.status,
            customerUnreadAt: now,
            updatedAt: now,
          },
        });
        await this.emailOutbox.enqueue(transaction, "support.customer_reply_received", {
          to: await this.supportAgentEmail(transaction),
          subject: `Ответ по обращению ${current.publicNumber}`,
          text: `${current.publicNumber}: новый ответ от ${normalizeEmail(input.senderAddress)}\n\n${body}`,
        });
        await transaction.internalAuditEvent.create({
          data: {
            eventType: "support.email_reply_received",
            actorType: "SYSTEM",
            metadata: { requestId: request.id, messageId: message.id },
          },
        });
        return true;
      });
      if (!accepted) {
        await this.scheduleObjectDeletion(uploadedObjectKeys);
      }
      return accepted;
    } catch (error) {
      await this.scheduleObjectDeletion(uploadedObjectKeys);
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  async getUnreadCount(requester: { userId?: string; internal?: boolean }) {
    const rows = requester.internal
      ? await this.database.$queryRaw<Array<{ requestId: string; unreadCount: number }>>`
          SELECT message."requestId", COUNT(*)::int AS "unreadCount"
          FROM "support_messages" AS message
          INNER JOIN "support_requests" AS request ON request."id" = message."requestId"
          WHERE message."authorType" = 'CUSTOMER'
            AND (request."supportReadAt" IS NULL OR message."createdAt" > request."supportReadAt")
          GROUP BY message."requestId"
          ORDER BY message."requestId"
        `
      : await this.database.$queryRaw<Array<{ requestId: string; unreadCount: number }>>`
          SELECT message."requestId", COUNT(*)::int AS "unreadCount"
          FROM "support_messages" AS message
          INNER JOIN "support_requests" AS request ON request."id" = message."requestId"
          WHERE request."authorUserId" = ${requester.userId}::uuid
            AND message."authorType" = 'INTERNAL'
            AND (request."customerReadAt" IS NULL OR message."createdAt" > request."customerReadAt")
          GROUP BY message."requestId"
          ORDER BY message."requestId"
        `;
    return {
      totalCount: rows.reduce((total, row) => total + Number(row.unreadCount), 0),
      requests: rows.map((row) => ({
        requestId: row.requestId,
        unreadCount: Number(row.unreadCount),
      })),
    };
  }

  async markMessagesRead(
    requestId: string,
    throughMessageId: string,
    requester: { userId?: string; internal?: boolean },
  ) {
    return this.database.$transaction(async (transaction) => {
      const request = await transaction.supportRequest.findFirst({
        where: {
          id: requestId,
          ...(requester.internal ? {} : { authorUserId: requester.userId }),
        },
        select: { id: true, customerUnreadAt: true },
      });
      if (!request) throw new NotFoundException("Обращение не найдено");
      const message = await transaction.supportMessage.findFirst({
        where: { id: throughMessageId, requestId },
        select: { createdAt: true },
      });
      if (!message) throw new NotFoundException("Сообщение не найдено");
      const cursorWhere: Prisma.SupportRequestWhereInput = {
        id: request.id,
        OR: requester.internal
          ? [{ supportReadAt: null }, { supportReadAt: { lt: message.createdAt } }]
          : [{ customerReadAt: null }, { customerReadAt: { lt: message.createdAt } }],
      };
      await transaction.supportRequest.updateMany({
        where: cursorWhere,
        data: requester.internal
          ? {
              supportReadAt: message.createdAt,
              ...(request.customerUnreadAt && message.createdAt >= request.customerUnreadAt
                ? { customerUnreadAt: null }
                : {}),
            }
          : { customerReadAt: message.createdAt },
      });
      return { readThrough: message.createdAt };
    });
  }

  async listQueue(query: SupportQueueQueryDto) {
    const search = query.search?.trim();
    const where: Prisma.SupportRequestWhereInput = {
      ...(query.status
        ? { status: toDatabaseStatus(query.status) }
        : query.allStatuses === "true"
          ? {}
          : { status: { not: "CLOSED" } }),
      ...(query.reason ? { reason: toDatabaseReason(query.reason) } : {}),
      ...(query.source ? { source: query.source.toUpperCase() as "APP" | "PUBLIC" } : {}),
      ...(query.unread === "true" ? { customerUnreadAt: { not: null } } : {}),
      ...(search
        ? {
            OR: [
              { publicNumber: { contains: search, mode: "insensitive" } },
              { contactEmail: { contains: search, mode: "insensitive" } },
              { claimedAccountEmail: { contains: search, mode: "insensitive" } },
              { author: { email: { contains: search, mode: "insensitive" } } },
              { author: { profile: { fullName: { contains: search, mode: "insensitive" } } } },
            ],
          }
        : {}),
    };
    const [requests, total] = await Promise.all([
      this.database.supportRequest.findMany({
        where,
        orderBy: [{ customerUnreadAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
        skip: (query.page - 1) * SUPPORT_QUEUE_PAGE_SIZE,
        take: SUPPORT_QUEUE_PAGE_SIZE,
        include: {
          attachments: true,
          author: { select: { id: true, email: true, profile: { select: { fullName: true } } } },
          assignedTo: { select: { id: true, email: true } },
          company: { select: { name: true } },
          venue: { select: { name: true } },
        },
      }),
      this.database.supportRequest.count({ where }),
    ]);
    const venuePairs = requests.flatMap((request) =>
      request.authorUserId && request.venueId
        ? [{ userId: request.authorUserId, venueId: request.venueId }]
        : [],
    );
    const companyPairs = requests.flatMap((request) =>
      request.authorUserId && request.companyId
        ? [{ userId: request.authorUserId, companyId: request.companyId }]
        : [],
    );
    const [venueMemberships, companyMemberships] = await Promise.all([
      venuePairs.length
        ? this.database.venueMembership.findMany({
            where: { endedOn: null, OR: venuePairs },
            select: { userId: true, venueId: true, role: true },
          })
        : Promise.resolve([]),
      companyPairs.length
        ? this.database.companyMembership.findMany({
            where: { endedOn: null, OR: companyPairs },
            select: { userId: true, companyId: true, companyRole: true },
          })
        : Promise.resolve([]),
    ]);
    return {
      items: requests.map((request) => ({
        ...serializeRequest(request),
        author: request.author
          ? {
              id: request.author.id,
              email: request.author.email,
              fullName: request.author.profile?.fullName ?? "",
              role:
                venueMemberships.find(
                  (membership) =>
                    membership.userId === request.authorUserId &&
                    membership.venueId === request.venueId,
                )?.role ??
                companyMemberships.find(
                  (membership) =>
                    membership.userId === request.authorUserId &&
                    membership.companyId === request.companyId,
                )?.companyRole ??
                null,
            }
          : null,
        assignedTo: request.assignedTo,
        companyName: request.company?.name ?? null,
        venueName: request.venue?.name ?? null,
        publicContact:
          request.source === "PUBLIC" && request.contactEmail
            ? { email: request.contactEmail, claimedAccountEmail: request.claimedAccountEmail }
            : null,
      })),
      page: query.page,
      pageSize: SUPPORT_QUEUE_PAGE_SIZE,
      total,
    };
  }

  async getQueueItem(requestId: string) {
    const request = await this.database.supportRequest.findUnique({
      where: { id: requestId },
      include: {
        attachments: true,
        author: { select: { id: true, email: true, profile: { select: { fullName: true } } } },
        assignedTo: { select: { id: true, email: true } },
        company: { select: { name: true } },
        venue: { select: { name: true } },
      },
    });
    if (!request) throw new NotFoundException("Обращение не найдено");
    const [venueMembership, companyMembership] = request.authorUserId
      ? await Promise.all([
          request.venueId
            ? this.database.venueMembership.findFirst({
                where: {
                  userId: request.authorUserId,
                  venueId: request.venueId,
                  endedOn: null,
                },
                select: { role: true },
              })
            : Promise.resolve(null),
          request.companyId
            ? this.database.companyMembership.findFirst({
                where: {
                  userId: request.authorUserId,
                  companyId: request.companyId,
                  endedOn: null,
                },
                select: { companyRole: true },
              })
            : Promise.resolve(null),
        ])
      : [null, null];
    return {
      ...serializeRequest(request),
      author: request.author
        ? {
            id: request.author.id,
            email: request.author.email,
            fullName: request.author.profile?.fullName ?? "",
            role: venueMembership?.role ?? companyMembership?.companyRole ?? null,
          }
        : null,
      assignedTo: request.assignedTo,
      companyName: request.company?.name ?? null,
      venueName: request.venue?.name ?? null,
      publicContact:
        request.source === "PUBLIC" && request.contactEmail
          ? { email: request.contactEmail, claimedAccountEmail: request.claimedAccountEmail }
          : null,
    };
  }

  listInternalUsers(): Promise<Array<{ id: string; email: string }>> {
    return this.database.internalUser.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, email: true },
      orderBy: { emailNormalized: "asc" },
    });
  }

  async update(internalUserId: string, requestId: string, input: UpdateSupportRequestDto) {
    return this.database.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT "id" FROM "support_requests" WHERE "id" = ${requestId}::uuid FOR UPDATE`;
      const current = await transaction.supportRequest.findUnique({ where: { id: requestId } });
      if (!current) throw new NotFoundException("Обращение не найдено");

      let assignedToId = current.assignedToId;
      if (input.assignedToId !== undefined) {
        assignedToId = input.assignedToId;
        if (assignedToId) {
          const assignee = await transaction.internalUser.findFirst({
            where: { id: assignedToId, status: "ACTIVE" },
            select: { id: true },
          });
          if (!assignee) throw new NotFoundException("Внутренний сотрудник не найден");
        }
      }
      const status = input.status ? toDatabaseStatus(input.status) : current.status;
      if (current.status === "CLOSED" && assignedToId !== current.assignedToId) {
        throw new BadRequestException("Закрытое обращение доступно только для чтения");
      }
      if (status === "CLOSED" && current.status !== "CLOSED") {
        const activeGrant = await transaction.supportAccessGrant.findFirst({
          where: { requestId, revokedAt: null, expiresAt: { gt: new Date() } },
          select: { id: true },
        });
        if (activeGrant) {
          throw new BadRequestException(
            "Сначала отзовите временный доступ или дождитесь его истечения",
          );
        }
      }
      const updated = await transaction.supportRequest.update({
        where: { id: requestId },
        data: { status, assignedToId },
        include: { attachments: true },
      });
      if (status !== current.status) {
        await transaction.internalAuditEvent.create({
          data: {
            eventType: "support.request_status_changed",
            actorType: "INTERNAL_USER",
            actorId: internalUserId,
            internalUserId,
            metadata: { requestId, from: current.status, to: status },
          },
        });
      }
      if (assignedToId !== current.assignedToId) {
        await transaction.internalAuditEvent.create({
          data: {
            eventType: "support.request_assigned",
            actorType: "INTERNAL_USER",
            actorId: internalUserId,
            internalUserId,
            metadata: { requestId, assignedToId },
          },
        });
      }
      return serializeRequest(updated);
    });
  }

  revokeAccessBySupport(internalUserId: string, requestId: string, grantId: string) {
    return this.access.revokeGrantByInternalSupport(internalUserId, requestId, grantId);
  }

  async createDownloadUrl(
    requestId: string,
    attachmentId: string,
    requester: { userId?: string; internal?: boolean },
  ) {
    const attachment = await this.database.supportAttachment.findFirst({
      where: { id: attachmentId, requestId },
      include: { request: { select: { authorUserId: true } } },
    });
    if (!attachment || attachment.status !== "CLEAN") {
      throw new NotFoundException("Проверенное вложение не найдено");
    }
    if (!requester.internal && attachment.request.authorUserId !== requester.userId) {
      throw new NotFoundException("Проверенное вложение не найдено");
    }
    return {
      url: await this.storage.createDownloadUrl(
        attachment.objectKey,
        normalizeOriginalName(attachment.originalName),
        DOWNLOAD_URL_TTL_SECONDS,
      ),
      expiresInSeconds: DOWNLOAD_URL_TTL_SECONDS,
    };
  }

  async recordScanResult(attachmentId: string, status: "CLEAN" | "REJECTED", errorCode?: string) {
    return this.database.$transaction(async (transaction) => {
      const attachment = await transaction.supportAttachment.findUnique({
        where: { id: attachmentId },
        select: { id: true, requestId: true, objectKey: true, status: true },
      });
      if (!attachment || attachment.status !== "PENDING_SCAN") return false;
      const updated = await transaction.supportAttachment.updateMany({
        where: { id: attachmentId, status: "PENDING_SCAN" },
        data: { status, scanErrorCode: errorCode ?? null, scannedAt: new Date() },
      });
      if (!updated.count) return false;
      if (status === "REJECTED") {
        await transaction.supportRequestRetentionOutbox.createMany({
          data: [{ objectKey: attachment.objectKey }],
          skipDuplicates: true,
        });
      }
      await transaction.internalAuditEvent.create({
        data: {
          eventType:
            status === "CLEAN"
              ? "support.attachment_scan_completed"
              : "support.attachment_scan_failed",
          actorType: "SYSTEM",
          metadata: { requestId: attachment.requestId, attachmentId, status, errorCode },
        },
      });
      return true;
    });
  }

  async rejectPending(attachmentId: string) {
    return this.recordScanResult(attachmentId, "REJECTED", "SCAN_FAILED");
  }

  private async resolveContext(authorUserId: string, companyId?: string, venueId?: string) {
    if (venueId && !companyId) throw new BadRequestException("Для заведения требуется компания");
    if (venueId && companyId) {
      const workspace = await this.organizations.findWorkspaceForUser(
        authorUserId,
        companyId,
        venueId,
      );
      if (!workspace) throw new ForbiddenException("Выбранный контекст недоступен");
      return { companyId, venueId };
    }
    if (companyId) {
      const membership = await this.database.companyMembership.findFirst({
        where: {
          userId: authorUserId,
          companyId,
          endedOn: null,
        },
        select: { companyId: true },
      });
      if (!membership) throw new ForbiddenException("Выбранный контекст недоступен");
    }
    return { companyId: companyId ?? null, venueId: null };
  }

  private replyAddress(requestId: string): string {
    return `support+${requestId}@${this.config.getOrThrow<string>("SUPPORT_REPLY_DOMAIN")}`;
  }

  private async supportAgentEmail(transaction: Prisma.TransactionClient): Promise<string> {
    const accounts = await transaction.internalUser.findMany({
      where: { status: "ACTIVE", permissions: { has: "support_requests" } },
      select: { email: true },
      take: 2,
    });
    if (accounts.length !== 1) {
      throw new InternalServerErrorException(
        "Не настроен единственный активный аккаунт техподдержки",
      );
    }
    return accounts[0]!.email;
  }

  private async stageAttachments(files: SupportUploadFile[]) {
    assertAttachmentCapacity(
      0,
      0n,
      files.map(({ size }) => size),
    );
    const staged: Array<{
      id: string;
      originalName: string;
      contentType: string;
      objectKey: string;
      file: SupportUploadFile;
    }> = [];
    const uploadedObjectKeys: string[] = [];
    try {
      for (const file of files) {
        const content = file.path ? await readFile(file.path) : file.buffer;
        if (!content) throw new BadRequestException("Не удалось прочитать вложение");
        const validated = validateUpload(file, content);
        const id = randomUUID();
        const objectKey = `support-quarantine/${id}`;
        uploadedObjectKeys.push(objectKey);
        try {
          await this.storage.put({
            key: objectKey,
            body: file.path ? createReadStream(file.path) : file.buffer!,
            contentType: validated.contentType,
            fileName: validated.originalName,
          });
        } catch {
          throw new HttpException(
            {
              statusCode: HttpStatus.SERVICE_UNAVAILABLE,
              code: "SUPPORT_ATTACHMENT_STORAGE_UNAVAILABLE",
              message: "Не удалось загрузить вложения. Сообщение не отправлено.",
            },
            HttpStatus.SERVICE_UNAVAILABLE,
          );
        }
        staged.push({ id, ...validated, objectKey, file });
      }
      return { attachments: staged, uploadedObjectKeys };
    } catch (error) {
      await this.scheduleObjectDeletion(uploadedObjectKeys);
      throw error;
    }
  }

  private async assertRequestAttachmentCapacity(requestId: string, files: SupportUploadFile[]) {
    const aggregate = await this.database.supportAttachment.aggregate({
      where: { requestId },
      _count: true,
      _sum: { sizeBytes: true },
    });
    assertAttachmentCapacity(
      aggregate._count,
      aggregate._sum.sizeBytes ?? 0n,
      files.map(({ size }) => size),
    );
  }

  private async scheduleObjectDeletion(objectKeys: string[]) {
    if (!objectKeys.length) return;
    try {
      await this.database.supportRequestRetentionOutbox.createMany({
        data: objectKeys.map((objectKey) => ({ objectKey })),
        skipDuplicates: true,
      });
    } catch (error) {
      this.logger.warn(
        { errorType: error instanceof Error ? error.constructor.name : "UnknownError" },
        "Не удалось записать вложение в очередь очистки; выполняется немедленная попытка удаления",
      );
      await Promise.all(objectKeys.map((key) => this.storage.delete(key).catch(() => undefined)));
    }
  }
}

function toDatabaseReason(reason: SupportReasonDto | "error" | "other") {
  return {
    data_migration: "DATA_MIGRATION",
    login: "LOGIN",
    invitation: "INVITATION",
    error: "ERROR",
    other: "OTHER",
  }[reason] as "DATA_MIGRATION" | "LOGIN" | "INVITATION" | "ERROR" | "OTHER";
}

function toDatabaseStatus(status: SupportStatusDto) {
  return {
    new: "NEW",
    in_progress: "IN_PROGRESS",
    waiting_on_customer: "WAITING_ON_CUSTOMER",
    closed: "CLOSED",
  }[status] as "NEW" | "IN_PROGRESS" | "WAITING_ON_CUSTOMER" | "CLOSED";
}

function normalizeText(value: string | undefined, maxLength: number): string | undefined {
  const normalized = value
    ?.split("")
    .map((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || code === 127 ? " " : character;
    })
    .join("")
    .trim()
    .slice(0, maxLength);
  return normalized || undefined;
}

function normalizeEmail(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}

function isRedisUnavailableError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = "code" in error && typeof error.code === "string" ? error.code : "";
  return (
    error.name === "MaxRetriesPerRequestError" ||
    error.message === "Command timed out" ||
    error.message === "Stream isn't writeable and enableOfflineQueue options is false" ||
    /^(ECONN|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|EHOSTDOWN)/.test(code) ||
    (error.name === "ReplyError" &&
      /^(OOM |MISCONF |LOADING |TRYAGAIN |CLUSTERDOWN |MASTERDOWN |BUSY |READONLY )/.test(
        error.message,
      ))
  );
}

function hasAttachmentCapacity(existingCount: number, existingBytes: bigint, newSizes: number[]) {
  return (
    existingCount + newSizes.length <= SUPPORT_FILE_MAX_COUNT &&
    existingBytes + newSizes.reduce((total, size) => total + BigInt(size), 0n) <=
      BigInt(SUPPORT_REQUEST_MAX_BYTES)
  );
}

function assertAttachmentCapacity(
  existingCount: number,
  existingBytes: bigint,
  newSizes: number[],
) {
  if (newSizes.some((size) => size > SUPPORT_FILE_MAX_BYTES)) {
    throw new BadRequestException("Размер одного вложения не должен превышать 10 МиБ");
  }
  if (!hasAttachmentCapacity(existingCount, existingBytes, newSizes)) {
    throw new BadRequestException(
      "К обращению можно приложить не более пяти файлов и не более 30 МиБ суммарно",
    );
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function reasonLabel(reason: string): string {
  return (
    {
      DATA_MIGRATION: "Перенос данных",
      LOGIN: "Не могу войти",
      INVITATION: "Проблема с приглашением",
      ERROR: "Ошибка в приложении",
      OTHER: "Другой вопрос",
    }[reason] ?? "Обращение в поддержку"
  );
}

function isEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value);
}

function normalizeErrorId(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized && /^[A-Za-z0-9._:-]{1,128}$/u.test(normalized) ? normalized : undefined;
}

function validateUpload(file: SupportUploadFile, content: Buffer) {
  if (file.size > SUPPORT_FILE_MAX_BYTES) {
    throw new BadRequestException("Размер одного вложения не должен превышать 10 МиБ");
  }
  const originalName = normalizeOriginalName(
    file.originalname.replace(/\\/gu, "/").split("/").at(-1)?.trim() ?? "",
  );
  if (!originalName || originalName.length > 255) {
    throw new BadRequestException("Недопустимое имя файла");
  }
  const extension = originalName.split(".").at(-1)?.toLocaleLowerCase("en-US");
  const detected = detectFileType(content, extension ?? "");
  const suppliedType = file.mimetype.toLocaleLowerCase("en-US").split(";")[0];
  if (!detected || !detected.acceptedMimeTypes.includes(suppliedType)) {
    throw new BadRequestException("Формат вложения не поддерживается");
  }
  return { originalName, contentType: detected.contentType };
}

function detectFileType(buffer: Buffer, extension: string) {
  const startsWith = (...bytes: number[]) => bytes.every((byte, index) => buffer[index] === byte);
  switch (extension) {
    case "pdf":
      return buffer.subarray(0, 5).toString("ascii") === "%PDF-"
        ? { contentType: "application/pdf", acceptedMimeTypes: ["application/pdf"] }
        : null;
    case "xls":
      return startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)
        ? {
            contentType: "application/vnd.ms-excel",
            acceptedMimeTypes: ["application/vnd.ms-excel"],
          }
        : null;
    case "xlsx": {
      const content = buffer.toString("latin1");
      return startsWith(0x50, 0x4b, 0x03, 0x04) &&
        content.includes("[Content_Types].xml") &&
        content.includes("xl/")
        ? {
            contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            acceptedMimeTypes: [
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            ],
          }
        : null;
    }
    case "doc":
      return startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)
        ? { contentType: "application/msword", acceptedMimeTypes: ["application/msword"] }
        : null;
    case "docx": {
      const content = buffer.toString("latin1");
      return startsWith(0x50, 0x4b, 0x03, 0x04) &&
        content.includes("[Content_Types].xml") &&
        content.includes("word/document.xml")
        ? {
            contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            acceptedMimeTypes: [
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            ],
          }
        : null;
    }
    case "png":
      return buffer
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        ? { contentType: "image/png", acceptedMimeTypes: ["image/png"] }
        : null;
    case "jpg":
    case "jpeg":
      return buffer.length >= 3 && startsWith(0xff, 0xd8, 0xff)
        ? { contentType: "image/jpeg", acceptedMimeTypes: ["image/jpeg"] }
        : null;
    default:
      return null;
  }
}

function normalizeOriginalName(value: string): string {
  if (!/[ÐÑ][\u00a0-\u00ff]/u.test(value)) return value;
  const decoded = Buffer.from(value, "latin1").toString("utf8");
  return decoded.includes("\uFFFD") ? value : decoded;
}

function serializeRequest<
  T extends {
    id: string;
    publicNumber: string;
    source: string;
    contactEmail: string | null;
    claimedAccountEmail: string | null;
    reason: string;
    message: string;
    status: string;
    technicalContext: unknown;
    companyId: string | null;
    venueId: string | null;
    createdAt: Date;
    updatedAt: Date;
    attachments: Array<{
      id: string;
      originalName: string;
      contentType: string;
      sizeBytes: bigint;
      status: string;
      scanErrorCode: string | null;
      createdAt: Date;
      scannedAt: Date | null;
    }>;
  },
>(request: T) {
  return {
    id: request.id,
    publicNumber: request.publicNumber,
    source: request.source.toLocaleLowerCase("en-US"),
    publicContact:
      request.source === "PUBLIC" && request.contactEmail
        ? { email: request.contactEmail, claimedAccountEmail: request.claimedAccountEmail }
        : null,
    reason: request.reason.toLocaleLowerCase("en-US"),
    message: request.message,
    status: request.status.toLocaleLowerCase("en-US"),
    technicalContext: request.technicalContext,
    companyId: request.companyId,
    venueId: request.venueId,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    attachments: request.attachments.map((attachment) => ({
      id: attachment.id,
      originalName: normalizeOriginalName(attachment.originalName),
      contentType: attachment.contentType,
      sizeBytes: Number(attachment.sizeBytes),
      status: attachment.status.toLocaleLowerCase("en-US"),
      errorCode: attachment.scanErrorCode,
      createdAt: attachment.createdAt,
      scannedAt: attachment.scannedAt,
    })),
  };
}

type SupportMessageForSerialization = {
  id: string;
  authorType: string;
  authorUser?: { email: string; profile?: { fullName: string | null } | null } | null;
  authorEmail?: string | null;
  kind: string;
  body: string;
  createdAt: Date;
  attachments: Array<{
    id: string;
    originalName: string;
    contentType: string;
    sizeBytes: bigint;
    status: string;
    scanErrorCode: string | null;
    createdAt: Date;
    scannedAt: Date | null;
  }>;
  accessGrant?: {
    id: string;
    scopeType: string;
    company: { name: string };
    venue: { name: string } | null;
    expiresAt: Date;
    revokedAt: Date | null;
  } | null;
};

function serializeSupportMessage(message: SupportMessageForSerialization) {
  return {
    id: message.id,
    authorType: message.authorType.toLocaleLowerCase("en-US"),
    authorName:
      message.authorType === "INTERNAL"
        ? "Техподдержка"
        : message.authorUser?.profile?.fullName ||
          message.authorUser?.email ||
          message.authorEmail ||
          "Пользователь",
    kind: message.kind.toLocaleLowerCase("en-US"),
    body: message.body,
    createdAt: message.createdAt,
    attachments: message.attachments.map((attachment) => ({
      id: attachment.id,
      originalName: normalizeOriginalName(attachment.originalName),
      contentType: attachment.contentType,
      sizeBytes: Number(attachment.sizeBytes),
      status: attachment.status.toLocaleLowerCase("en-US"),
      errorCode: attachment.scanErrorCode,
      createdAt: attachment.createdAt,
      scannedAt: attachment.scannedAt,
    })),
    accessGrant: message.accessGrant
      ? {
          id: message.accessGrant.id,
          scopeType: message.accessGrant.scopeType,
          companyName: message.accessGrant.company.name,
          venueName: message.accessGrant.venue?.name ?? null,
          expiresAt: message.accessGrant.expiresAt,
          revokedAt: message.accessGrant.revokedAt,
          active: !message.accessGrant.revokedAt && message.accessGrant.expiresAt > new Date(),
        }
      : null,
  };
}
