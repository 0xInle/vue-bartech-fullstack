DROP TABLE IF EXISTS "internal_recovery_codes";
DROP TABLE IF EXISTS "internal_auth_challenges";
DROP TYPE IF EXISTS "InternalChallengePurpose";

ALTER TABLE "internal_users" DROP COLUMN IF EXISTS "totpSecretCiphertext";
ALTER TABLE "internal_users" DROP COLUMN IF EXISTS "totpSecretIv";
ALTER TABLE "internal_users" DROP COLUMN IF EXISTS "totpSecretAuthTag";
ALTER TABLE "internal_users" DROP COLUMN IF EXISTS "lastAcceptedTotpStep";
ALTER TABLE "internal_users" DROP COLUMN IF EXISTS "totpFailureCount";
ALTER TABLE "internal_users" DROP COLUMN IF EXISTS "totpAuthenticatorDisabledAt";
ALTER TABLE "internal_users" DROP COLUMN IF EXISTS "setupTokenHash";
ALTER TABLE "internal_users" DROP COLUMN IF EXISTS "setupTokenExpiresAt";

DROP TYPE IF EXISTS "InternalUserStatus_new";
CREATE TYPE "InternalUserStatus_new" AS ENUM ('ACTIVE', 'DISABLED');
ALTER TABLE "internal_users" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "internal_users"
  ALTER COLUMN "status" TYPE "InternalUserStatus_new"
  USING (
    CASE
      WHEN "status"::text = 'DISABLED' OR "passwordHash" IS NULL THEN 'DISABLED'
      ELSE 'ACTIVE'
    END
  )::"InternalUserStatus_new";
DROP TYPE "InternalUserStatus";
ALTER TYPE "InternalUserStatus_new" RENAME TO "InternalUserStatus";
ALTER TABLE "internal_users" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';
