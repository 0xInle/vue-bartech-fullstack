import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { Prisma, PrismaClient } from "@indiebar/database";
import { PrismaPg } from "@prisma/adapter-pg";
import argon2 from "argon2";

loadEnv({ path: resolve(fileURLToPath(new URL("../../../.env.local", import.meta.url))) });

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString:
      process.env.DATABASE_URL?.trim() ||
      "postgresql://indiebar:indiebar_local@localhost:5432/indiebar?schema=public",
  }),
});

const [action, emailInput, permissionInput] = process.argv.slice(2);
const email = emailInput?.trim();
const normalizedEmail = email?.toLowerCase();
const allowedPermissions = new Set([
  "support_requests",
  "service_access",
  "global_catalog",
  "internal_audit",
  "product_analytics",
  "venue_access_recovery",
]);

function createPassword(): string {
  return randomBytes(32).toString("base64url");
}

async function run(): Promise<void> {
  if (!email || !normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) {
    throw new Error("Укажите корректный email внутреннего сотрудника");
  }
  if (action === "create") {
    const permissions = permissionInput
      ? permissionInput
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean)
      : [];
    if (permissions.some((permission) => !allowedPermissions.has(permission))) {
      throw new Error(`Разрешения должны быть из списка: ${[...allowedPermissions].join(", ")}`);
    }
    const password = createPassword();
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('indiebar:internal-user-permissions'))::text`;
      if (permissions.includes("support_requests")) {
        const existingSupport = await tx.internalUser.findFirst({
          where: { status: "ACTIVE", permissions: { has: "support_requests" } },
        });
        if (existingSupport) throw new Error("Активный аккаунт поддержки уже существует");
      }
      if (permissions.includes("venue_access_recovery")) {
        const existingOwner = await tx.internalUser.findFirst({
          where: { permissions: { has: "venue_access_recovery" } },
        });
        if (existingOwner) throw new Error("Разрешение уже назначено внутреннему аккаунту");
      }
      const created = await tx.internalUser.create({
        data: {
          email,
          emailNormalized: normalizedEmail,
          permissions,
          passwordHash,
          status: "ACTIVE",
        },
      });
      await tx.internalAuditEvent.create({
        data: { eventType: "account.created", actorType: "OPERATOR", internalUserId: created.id },
      });
    });
    console.log(`Внутренний аккаунт ${email} создан. Одноразовый пароль: ${password}`);
    return;
  }

  if (action === "reset") {
    const user = await prisma.internalUser.findUnique({
      where: { emailNormalized: normalizedEmail },
    });
    if (!user) throw new Error("Внутренний аккаунт не найден");
    const password = createPassword();
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('indiebar:internal-user-permissions'))::text`;
      if (user.permissions.includes("support_requests")) {
        const existingSupport = await tx.internalUser.findFirst({
          where: {
            id: { not: user.id },
            status: "ACTIVE",
            permissions: { has: "support_requests" },
          },
        });
        if (existingSupport) throw new Error("Активный аккаунт поддержки уже существует");
      }
      if (user.permissions.includes("venue_access_recovery")) {
        const existingOwner = await tx.internalUser.findFirst({
          where: { id: { not: user.id }, permissions: { has: "venue_access_recovery" } },
        });
        if (existingOwner) throw new Error("Разрешение уже назначено другому аккаунту");
      }
      await tx.$queryRaw`SELECT "id" FROM "internal_sessions" WHERE "internalUserId" = ${user.id}::uuid ORDER BY "id" FOR UPDATE`;
      await tx.internalSession.updateMany({
        where: { internalUserId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await endServiceSessions(tx, user.id, "internal_password_reset");
      await tx.internalUser.update({
        where: { id: user.id },
        data: { status: "ACTIVE", passwordHash },
      });
      await tx.internalAuditEvent.create({
        data: {
          eventType: "account.password_reset",
          actorType: "OPERATOR",
          internalUserId: user.id,
        },
      });
    });
    console.log(`Пароль внутреннего аккаунта ${email} сброшен. Одноразовый пароль: ${password}`);
    return;
  }

  if (action === "disable") {
    const user = await prisma.internalUser.findUnique({
      where: { emailNormalized: normalizedEmail },
    });
    if (!user) throw new Error("Внутренний аккаунт не найден");
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "internal_sessions" WHERE "internalUserId" = ${user.id}::uuid ORDER BY "id" FOR UPDATE`;
      await tx.internalSession.updateMany({
        where: { internalUserId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await endServiceSessions(tx, user.id, "internal_user_disabled");
      await tx.internalUser.update({
        where: { id: user.id },
        data: { status: "DISABLED" },
      });
      await tx.internalAuditEvent.create({
        data: { eventType: "account.disabled", actorType: "OPERATOR", internalUserId: user.id },
      });
    });
    console.log(`Внутренний аккаунт ${email} отключён`);
    return;
  }

  throw new Error(
    "Использование: internal-user create <email> [permissions через запятую] | reset <email> | disable <email>",
  );
}

async function endServiceSessions(
  tx: Prisma.TransactionClient,
  internalUserId: string,
  reason: string,
) {
  const candidateSessions = await tx.serviceSession.findMany({
    where: { internalUserId, endedAt: null },
    select: { grantId: true },
  });
  const grantIds = [...new Set(candidateSessions.map(({ grantId }) => grantId))].sort();
  for (const grantId of grantIds) {
    await tx.$queryRaw`SELECT "id" FROM "support_access_grants" WHERE "id" = ${grantId}::uuid FOR UPDATE`;
  }
  const sessions = await tx.serviceSession.findMany({
    where: { internalUserId, endedAt: null },
    orderBy: { id: "asc" },
    include: { grant: { select: { id: true, companyId: true, venueId: true } } },
  });
  const endedAt = new Date();
  for (const session of sessions) {
    const endReason = session.expiresAt <= endedAt ? "expired" : reason;
    const ended = await tx.serviceSession.updateMany({
      where: { id: session.id, endedAt: null },
      data: { endedAt, endReason },
    });
    if (ended.count !== 1) continue;
    await tx.auditEvent.create({
      data: {
        eventType: "service_access.ended",
        actorType: "SYSTEM",
        serviceSessionId: session.id,
        companyId: session.grant.companyId,
        venueId: session.grant.venueId,
        entityType: "SUPPORT_ACCESS_GRANT",
        entityId: session.grant.id,
        metadata: { reason: endReason },
      },
    });
    await tx.internalAuditEvent.create({
      data: {
        eventType: "service_access.ended",
        actorType: "SYSTEM",
        internalUserId,
        companyId: session.grant.companyId,
        venueId: session.grant.venueId,
        serviceSessionId: session.id,
        metadata: {
          grantId: session.grant.id,
          serviceSessionId: session.id,
          actorId: internalUserId,
          reason: endReason,
        },
      },
    });
  }
}

run()
  .catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : "Не удалось выполнить операторскую операцию",
    );
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
