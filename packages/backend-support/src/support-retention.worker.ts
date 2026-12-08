import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { DATABASE_CLIENT, type PrismaClient } from "@indiebar/database";
import { FILE_STORAGE, type FileStorage } from "@indiebar/backend-files";
import { SupportService } from "./support.service.js";

@Injectable()
export class SupportRequestRetentionWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SupportRequestRetentionWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    @Inject(DATABASE_CLIENT) private readonly database: PrismaClient,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly support: SupportService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.dispatch(), 30_000);
    void this.dispatch();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async dispatch(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.support.enforceRequestLimit();
      const pending = await this.database.supportRequestRetentionOutbox.findMany({
        where: { deliveredAt: null, nextAttemptAt: { lte: new Date() } },
        orderBy: { createdAt: "asc" },
        take: 50,
      });
      for (const item of pending) {
        try {
          await this.storage.delete(item.objectKey);
          await this.database.supportRequestRetentionOutbox.updateMany({
            where: { id: item.id, deliveredAt: null },
            data: { deliveredAt: new Date() },
          });
        } catch (error) {
          const attemptCount = item.attemptCount + 1;
          const delaySeconds = Math.min(21_600, 15 * 2 ** Math.min(attemptCount - 1, 10));
          await this.database.supportRequestRetentionOutbox.updateMany({
            where: { id: item.id, deliveredAt: null },
            data: {
              attemptCount,
              nextAttemptAt: new Date(Date.now() + delaySeconds * 1000),
            },
          });
          this.logger.warn(
            {
              outboxId: item.id,
              attemptCount,
              errorType: error instanceof Error ? error.constructor.name : "UnknownError",
            },
            "Не удалось удалить объект вложения поддержки; повторная попытка будет выполнена позже",
          );
        }
      }
    } catch (error) {
      this.logger.error(
        { errorType: error instanceof Error ? error.constructor.name : "UnknownError" },
        "Не удалось выполнить обслуживание очереди обращений",
      );
    } finally {
      this.running = false;
    }
  }
}
