import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import type { SupportUploadFile } from "@indiebar/backend-support";

export const SUPPORT_UPLOAD_DIRECTORY = join(tmpdir(), "indiebar-support-uploads");

export const supportUploadOptions = {
  dest: SUPPORT_UPLOAD_DIRECTORY,
};

const logger = new Logger("SupportUploadFiles");

export async function cleanupSupportUploads(files?: SupportUploadFile[]): Promise<void> {
  const results = await Promise.allSettled(
    (files ?? []).flatMap((file) => (file.path ? [rm(file.path, { force: true })] : [])),
  );
  const failures = results.filter((result) => result.status === "rejected");
  if (failures.length) {
    logger.warn({ count: failures.length }, "Не удалось сразу удалить временные файлы поддержки");
  }
}

@Injectable()
export class SupportUploadTempCleanup implements OnModuleInit {
  async onModuleInit(): Promise<void> {
    await mkdir(SUPPORT_UPLOAD_DIRECTORY, { recursive: true });
    const expiredBefore = Date.now() - 24 * 60 * 60 * 1000;
    const entries = await readdir(SUPPORT_UPLOAD_DIRECTORY, { withFileTypes: true });
    await Promise.all(
      entries
        .filter((entry) => entry.isFile())
        .map(async (entry) => {
          const path = join(SUPPORT_UPLOAD_DIRECTORY, entry.name);
          try {
            if ((await stat(path)).mtimeMs < expiredBefore) await rm(path, { force: true });
          } catch (error) {
            if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
              throw error;
          }
        }),
    );
  }
}
