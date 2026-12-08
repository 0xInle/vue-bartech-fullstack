import { createHash, randomBytes } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { DATABASE_CLIENT, REDIS_CLIENT, Prisma, PrismaClient } from "@indiebar/database";
import argon2 from "argon2";
import type { Redis } from "ioredis";
import {
  INTERNAL_SESSION_ABSOLUTE_MS,
  INTERNAL_SESSION_IDLE_MS,
  normalizeEmail,
  normalizePassword,
} from "../auth/identity.helpers.js";

const INVALID_CREDENTIALS = "Неверный email или пароль";
const DUMMY_PASSWORD_HASH = argon2.hash(randomBytes(32).toString("hex"), {
  type: argon2.argon2id,
});

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

@Injectable()
export class InternalAuthService {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly database: PrismaClient,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async limitSource(ip: string, action: string): Promise<void> {
    const key = `indiebar:internal-auth:${action}:${hash(ip)}`;
    const count = (await this.redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
      1,
      key,
      60,
    )) as number;
    if (count > 20) {
      throw new HttpException(
        "Слишком много попыток. Попробуйте позже",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async login(email: string, password: string, ip: string) {
    await this.limitSource(ip, "login");
    const normalizedEmail = normalizeEmail(email);
    await this.waitForAccountThrottle(normalizedEmail);
    const user = await this.database.internalUser.findUnique({
      where: { emailNormalized: normalizedEmail },
    });
    const passwordValid = await argon2
      .verify(user?.passwordHash ?? (await DUMMY_PASSWORD_HASH), password)
      .catch(() => false);
    if (!user || user.status !== "ACTIVE" || !user.passwordHash || !passwordValid) {
      await this.recordFailure(normalizedEmail);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const token = randomBytes(32).toString("base64url");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + INTERNAL_SESSION_IDLE_MS);
    await this.database.$transaction(async (transaction) => {
      await transaction.internalSession.create({
        data: { internalUserId: user.id, tokenHash: hash(token), expiresAt },
      });
      await transaction.internalAuditEvent.create({
        data: {
          eventType: "session.created",
          actorType: "INTERNAL_USER",
          actorId: user.id,
          internalUserId: user.id,
        },
      });
    });
    await this.redis.del(`indiebar:internal-auth:account-failures:${hash(normalizedEmail)}`);
    return { token, expiresAt };
  }

  async changeCredentials(
    internalUserId: string,
    currentSessionId: string,
    input: {
      currentPassword: string;
      newEmail?: string;
      newPassword?: string;
      confirmPassword?: string;
    },
    ip: string,
  ) {
    await this.limitSource(ip, "credential-change");
    const requestedEmail =
      input.newEmail === undefined ? undefined : normalizeEmail(input.newEmail);
    if (input.newPassword !== undefined && input.newPassword !== input.confirmPassword) {
      throw new BadRequestException("Новые пароли не совпадают");
    }

    try {
      const updated = await this.database.$transaction(async (transaction) => {
        await transaction.$queryRaw`SELECT "id" FROM "internal_users" WHERE "id" = ${internalUserId}::uuid FOR UPDATE`;
        const user = await transaction.internalUser.findUnique({ where: { id: internalUserId } });
        if (
          !user ||
          user.status !== "ACTIVE" ||
          !user.passwordHash ||
          !(await argon2.verify(user.passwordHash, input.currentPassword).catch(() => false))
        ) {
          throw new UnauthorizedException("Текущий пароль неверен");
        }
        const nextEmail = requestedEmail ?? user.emailNormalized;
        const emailChanged = nextEmail !== user.emailNormalized;
        const passwordChanged = input.newPassword !== undefined;
        if (!emailChanged && !passwordChanged) {
          throw new BadRequestException("Укажите новый email или новый пароль");
        }
        if (input.newPassword !== undefined) {
          const normalizedPassword = normalizePassword(input.newPassword, nextEmail);
          if (await argon2.verify(user.passwordHash, normalizedPassword).catch(() => false)) {
            throw new BadRequestException("Новый пароль должен отличаться от текущего");
          }
        }
        if (emailChanged) {
          const existing = await transaction.internalUser.findUnique({
            where: { emailNormalized: nextEmail },
            select: { id: true },
          });
          if (existing && existing.id !== internalUserId) {
            throw new ConflictException("Этот email уже используется");
          }
        }

        const allSessionIds = await this.lockInternalSessions(transaction, internalUserId);
        if (!allSessionIds.includes(currentSessionId)) {
          throw new UnauthorizedException("Внутренняя сессия завершена");
        }
        const otherSessionIds = allSessionIds.filter((id) => id !== currentSessionId);
        const now = new Date();
        if (otherSessionIds.length) {
          await transaction.internalSession.updateMany({
            where: { id: { in: otherSessionIds }, revokedAt: null },
            data: { revokedAt: now },
          });
          await this.endServiceSessions(
            transaction,
            internalUserId,
            "internal_credentials_changed",
            otherSessionIds,
          );
        }

        let passwordHash: string | undefined;
        if (input.newPassword !== undefined) {
          passwordHash = await argon2.hash(normalizePassword(input.newPassword, nextEmail), {
            type: argon2.argon2id,
          });
        }
        const account = await transaction.internalUser.update({
          where: { id: internalUserId },
          data: {
            ...(emailChanged ? { email: input.newEmail!.trim(), emailNormalized: nextEmail } : {}),
            ...(passwordHash ? { passwordHash } : {}),
          },
          select: { id: true, email: true, emailNormalized: true },
        });
        if (emailChanged) {
          await transaction.internalAuditEvent.create({
            data: {
              eventType: "account.email_changed",
              actorType: "INTERNAL_USER",
              actorId: internalUserId,
              internalUserId,
              metadata: { emailChanged: true },
            },
          });
        }
        if (passwordChanged) {
          await transaction.internalAuditEvent.create({
            data: {
              eventType: "account.password_changed",
              actorType: "INTERNAL_USER",
              actorId: internalUserId,
              internalUserId,
              metadata: { passwordChanged: true },
            },
          });
        }
        return account;
      });
      await this.redis.del(
        `indiebar:internal-auth:account-failures:${hash(normalizeEmail(input.newEmail ?? updated.email))}`,
      );
      return { accepted: true as const, email: updated.email };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("Этот email уже используется");
      throw error;
    }
  }

  async currentSession(token: string) {
    const now = new Date();
    const session = await this.database.internalSession.findUnique({
      where: { tokenHash: hash(token) },
      include: { internalUser: true },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= now ||
      session.createdAt.getTime() + INTERNAL_SESSION_ABSOLUTE_MS <= now.getTime() ||
      session.internalUser.status !== "ACTIVE"
    ) {
      if (session) {
        await this.database.$transaction(async (transaction) => {
          const lockedSessionIds = await this.lockInternalSessions(
            transaction,
            session.internalUserId,
          );
          const latestSession = await transaction.internalSession.findUnique({
            where: { id: session.id },
            include: { internalUser: { select: { status: true } } },
          });
          const stillInvalid =
            !latestSession ||
            Boolean(latestSession.revokedAt) ||
            latestSession.expiresAt <= new Date() ||
            latestSession.createdAt.getTime() + INTERNAL_SESSION_ABSOLUTE_MS <= Date.now() ||
            latestSession.internalUser.status !== "ACTIVE";
          if (!stillInvalid || !lockedSessionIds.length) return;
          const sessionIds =
            latestSession?.internalUser.status === "ACTIVE"
              ? lockedSessionIds.filter((id) => id === session.id)
              : lockedSessionIds;
          if (!sessionIds.length) return;
          await transaction.internalSession.updateMany({
            where: { id: { in: sessionIds }, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          await this.endServiceSessions(
            transaction,
            session.internalUserId,
            "internal_session_ended",
            sessionIds,
          );
        });
      }
      throw new UnauthorizedException("Внутренняя сессия завершена");
    }
    const absoluteExpiry = new Date(session.createdAt.getTime() + INTERNAL_SESSION_ABSOLUTE_MS);
    const expiresAt = new Date(
      Math.min(now.getTime() + INTERNAL_SESSION_IDLE_MS, absoluteExpiry.getTime()),
    );
    if (session.lastActivityAt.getTime() < now.getTime() - 60_000) {
      await this.database.internalSession.update({
        where: { id: session.id },
        data: { lastActivityAt: now, expiresAt },
      });
    }
    return {
      user: {
        id: session.internalUser.id,
        email: session.internalUser.email,
        permissions: session.internalUser.permissions,
        sessionId: session.id,
      },
      expiresAt,
    };
  }

  async logout(token: string, all = false) {
    const session = await this.database.internalSession.findUnique({
      where: { tokenHash: hash(token) },
    });
    if (!session) return;
    await this.database.$transaction(async (transaction) => {
      const sessionIds = await this.lockInternalSessions(
        transaction,
        session.internalUserId,
        all ? undefined : session.id,
      );
      await transaction.internalSession.updateMany({
        where: { id: { in: sessionIds }, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.endServiceSessions(
        transaction,
        session.internalUserId,
        "internal_session_ended",
        sessionIds,
      );
      await transaction.internalAuditEvent.create({
        data: {
          eventType: all ? "sessions.revoked_all" : "session.revoked",
          actorType: "INTERNAL_USER",
          actorId: session.internalUserId,
          internalUserId: session.internalUserId,
        },
      });
    });
  }

  private async endServiceSessions(
    transaction: Prisma.TransactionClient,
    internalUserId: string,
    reason: string,
    internalSessionIds: string[],
  ) {
    const activeSessions = await transaction.serviceSession.findMany({
      where: {
        internalUserId,
        endedAt: null,
        internalSessionId: { in: internalSessionIds },
      },
      select: { grantId: true },
    });
    if (!activeSessions.length) return;
    const grantIds = [...new Set(activeSessions.map(({ grantId }) => grantId))].sort();
    for (const grantId of grantIds) {
      await transaction.$queryRaw`SELECT "id" FROM "support_access_grants" WHERE "id" = ${grantId}::uuid FOR UPDATE`;
    }
    const sessions = await transaction.serviceSession.findMany({
      where: {
        internalUserId,
        endedAt: null,
        internalSessionId: { in: internalSessionIds },
      },
      orderBy: { id: "asc" },
      include: { grant: { select: { id: true, companyId: true, venueId: true } } },
    });
    const endedAt = new Date();
    for (const session of sessions) {
      const endReason = session.expiresAt <= endedAt ? "expired" : reason;
      const ended = await transaction.serviceSession.updateMany({
        where: { id: session.id, endedAt: null },
        data: { endedAt, endReason },
      });
      if (ended.count !== 1) continue;
      const actorType = endReason === "expired" ? "SYSTEM" : "INTERNAL_USER";
      await transaction.auditEvent.create({
        data: {
          eventType: "service_access.ended",
          actorType,
          ...(actorType === "INTERNAL_USER" ? { internalUserId } : {}),
          serviceSessionId: session.id,
          companyId: session.grant.companyId,
          venueId: session.grant.venueId,
          entityType: "SUPPORT_ACCESS_GRANT",
          entityId: session.grant.id,
          metadata: { reason: endReason },
        },
      });
      await transaction.internalAuditEvent.create({
        data: {
          eventType: "service_access.ended",
          actorType,
          ...(actorType === "INTERNAL_USER" ? { internalUserId } : {}),
          companyId: session.grant.companyId,
          venueId: session.grant.venueId,
          serviceSessionId: session.id,
          metadata: {
            grantId: session.grant.id,
            serviceSessionId: session.id,
            ...(actorType === "INTERNAL_USER" ? { actorId: internalUserId } : {}),
            reason: endReason,
          },
        },
      });
    }
  }

  private async lockInternalSessions(
    transaction: Prisma.TransactionClient,
    internalUserId: string,
    internalSessionId?: string,
  ) {
    const rows = internalSessionId
      ? await transaction.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "internal_sessions"
          WHERE "internalUserId" = ${internalUserId}::uuid AND "id" = ${internalSessionId}::uuid
          ORDER BY "id" FOR UPDATE
        `
      : await transaction.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "internal_sessions"
          WHERE "internalUserId" = ${internalUserId}::uuid AND "revokedAt" IS NULL
          ORDER BY "id" FOR UPDATE
        `;
    return rows.map(({ id }) => id);
  }

  private async recordFailure(emailNormalized: string): Promise<void> {
    const key = `indiebar:internal-auth:account-failures:${hash(emailNormalized)}`;
    await this.redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
      1,
      key,
    );
  }

  private async waitForAccountThrottle(emailNormalized: string): Promise<void> {
    const failures = await this.redis.get(
      `indiebar:internal-auth:account-failures:${hash(emailNormalized)}`,
    );
    const delay = Math.min(Number(failures ?? 0) * 200, 2_000);
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
