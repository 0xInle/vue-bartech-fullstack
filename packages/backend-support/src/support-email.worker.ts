import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { SupportService, type SupportUploadFile } from "./support.service.js";

const MAX_RAW_MESSAGE_BYTES = 140 * 1024 * 1024;
const MAX_MESSAGES_PER_POLL = 20;

@Injectable()
export class SupportEmailWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SupportEmailWorker.name);
  private timer?: NodeJS.Timeout;
  private active = false;

  constructor(
    private readonly config: ConfigService,
    private readonly support: SupportService,
  ) {}

  onModuleInit(): void {
    if (!this.config.get<boolean>("SUPPORT_IMAP_ENABLED", false)) {
      this.logger.log("Входящая почта поддержки отключена конфигурацией");
      return;
    }
    this.timer = setInterval(() => void this.poll(), 15_000);
    void this.poll();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async poll(): Promise<void> {
    if (this.active) return;
    this.active = true;
    let client: ImapFlow | undefined;
    try {
      client = await this.createClient();
      client.on("error", (error) => {
        this.logger.warn(
          { errorType: error.constructor.name },
          "Ошибка соединения с почтовым ящиком поддержки",
        );
      });
      await client.connect();
      const lock = await client.getMailboxLock("INBOX");
      try {
        const unread = await client.search({ seen: false }, { uid: true });
        const uids = (unread || []).slice(-MAX_MESSAGES_PER_POLL);
        if (!uids.length) return;
        for (const uid of uids) {
          const message = await client.fetchOne(
            uid,
            { uid: true, source: true, size: true },
            { uid: true },
          );
          if (
            !message ||
            !message.source ||
            (message.size ?? message.source.length) > MAX_RAW_MESSAGE_BYTES
          ) {
            await this.markSeen(client, uid);
            this.logger.warn({ uid }, "Почтовое сообщение превышает допустимый размер");
            continue;
          }
          try {
            await this.processMessage(message.source);
            await this.markSeen(client, message.uid);
          } catch (error) {
            if (error instanceof BadRequestException) {
              await this.markSeen(client, message.uid);
            }
            this.logger.warn(
              {
                uid: message.uid,
                errorType: error instanceof Error ? error.constructor.name : "UnknownError",
              },
              "Не удалось обработать входящий ответ поддержки",
            );
          }
        }
      } finally {
        lock.release();
      }
    } catch (error) {
      this.logger.warn(
        { errorType: error instanceof Error ? error.constructor.name : "UnknownError" },
        "Не удалось проверить входящий ящик поддержки",
      );
    } finally {
      await client?.logout().catch(() => undefined);
      this.active = false;
    }
  }

  private async createClient(): Promise<ImapFlow> {
    const caPath = this.config.get<string>("SUPPORT_IMAP_TLS_CA_PATH");
    const ca = caPath ? await readFile(caPath) : undefined;
    const production = this.config.get<string>("NODE_ENV") === "production";
    return new ImapFlow({
      host: this.config.getOrThrow<string>("SUPPORT_IMAP_HOST"),
      port: this.config.get<number>("SUPPORT_IMAP_PORT", 993),
      secure: true,
      auth: {
        user: this.config.getOrThrow<string>("SUPPORT_IMAP_USER"),
        pass: this.config.getOrThrow<string>("SUPPORT_IMAP_PASSWORD"),
      },
      tls: { rejectUnauthorized: production || Boolean(ca), ...(ca ? { ca } : {}) },
      logger: false,
    });
  }

  private async processMessage(source: Buffer): Promise<void> {
    let parsed: Awaited<ReturnType<typeof simpleParser>>;
    try {
      parsed = await simpleParser(source, { skipHtmlToText: false });
    } catch {
      throw new BadRequestException("Не удалось разобрать почтовое сообщение");
    }
    if (isAutomaticReply(parsed.headers)) return;
    const sender = parsed.from?.value ?? [];
    if (sender.length !== 1 || !sender[0]?.address) return;
    const requestId = findRequestId(
      parsed.to,
      parsed.headers,
      this.config.getOrThrow<string>("SUPPORT_REPLY_DOMAIN"),
    );
    if (!requestId) return;
    const files: SupportUploadFile[] = parsed.attachments.map((attachment) => ({
      originalname: attachment.filename ?? "attachment",
      mimetype: attachment.contentType,
      size: attachment.content.length,
      buffer: attachment.content,
    }));
    const externalMessageKey = createHash("sha256")
      .update(parsed.messageId?.trim() || source)
      .digest("hex");
    await this.support.receiveEmailReply({
      requestId,
      senderAddress: sender[0].address,
      externalMessageKey,
      body: parsed.text ?? "",
      files,
    });
  }

  private markSeen(client: ImapFlow, uid: number): Promise<boolean> {
    return client.messageFlagsAdd(uid, ["\\Seen"], { uid: true });
  }
}

function findRequestId(
  to: Awaited<ReturnType<typeof simpleParser>>["to"],
  headers: Awaited<ReturnType<typeof simpleParser>>["headers"],
  replyDomain: string,
): string | null {
  const addresses = Array.isArray(to) ? to.flatMap((item) => item.value) : (to?.value ?? []);
  const deliveredTo = headers.get("delivered-to");
  const deliveredAddress =
    typeof deliveredTo === "object" && deliveredTo !== null && "value" in deliveredTo
      ? String(deliveredTo.value)
      : "";
  const candidates = [...addresses.map(({ address }) => address ?? ""), deliveredAddress];
  const escapedDomain = replyDomain.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  for (const candidate of candidates) {
    const match = candidate.match(new RegExp(`^support\\+([0-9a-f-]{36})@${escapedDomain}$`, "iu"));
    if (match) return match[1];
  }
  return null;
}

function isAutomaticReply(headers: Awaited<ReturnType<typeof simpleParser>>["headers"]): boolean {
  const autoSubmitted = headers.get("auto-submitted");
  if (autoSubmitted) {
    const value =
      typeof autoSubmitted === "object" && "value" in autoSubmitted
        ? String(autoSubmitted.value)
        : String(autoSubmitted);
    if (value.toLocaleLowerCase("en-US") !== "no") return true;
  }
  return headers.has("x-auto-response-suppress");
}
