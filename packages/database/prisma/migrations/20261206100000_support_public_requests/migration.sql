ALTER TYPE "SupportRequestReason" ADD VALUE 'LOGIN';
ALTER TYPE "SupportRequestReason" ADD VALUE 'INVITATION';

CREATE TYPE "SupportRequestSource" AS ENUM ('APP', 'PUBLIC');

ALTER TABLE "support_requests"
  ADD COLUMN "publicNumber" TEXT,
  ADD COLUMN "source" "SupportRequestSource" NOT NULL DEFAULT 'APP',
  ADD COLUMN "contactEmail" TEXT,
  ADD COLUMN "claimedAccountEmail" TEXT,
  ADD COLUMN "customerUnreadAt" TIMESTAMPTZ(6);

ALTER TABLE "support_messages" ADD COLUMN "authorEmail" TEXT;

CREATE TYPE "SupportEmailReceiptStatus" AS ENUM ('PROCESSED');

CREATE TABLE "support_email_receipts" (
  "id" UUID NOT NULL,
  "externalMessageKey" TEXT NOT NULL,
  "requestId" UUID,
  "status" "SupportEmailReceiptStatus" NOT NULL,
  "receivedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "support_email_receipts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "support_email_receipts_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "support_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

UPDATE "support_requests"
SET "publicNumber" = 'IB-' || upper(substr(md5("id"::text), 1, 10))
WHERE "publicNumber" IS NULL;

ALTER TABLE "support_requests" ALTER COLUMN "publicNumber" SET NOT NULL;
CREATE UNIQUE INDEX "support_requests_public_number_key" ON "support_requests"("publicNumber");
CREATE UNIQUE INDEX "support_email_receipts_message_key" ON "support_email_receipts"("externalMessageKey");
CREATE INDEX "support_email_receipts_request_received_idx" ON "support_email_receipts"("requestId", "receivedAt");

UPDATE "support_requests" AS request
SET "customerUnreadAt" = (
  SELECT message."createdAt"
  FROM "support_messages" AS message
  WHERE message."requestId" = request."id"
    AND message."authorType" = 'CUSTOMER'
  ORDER BY message."createdAt" DESC, message."id" DESC
  LIMIT 1
)
WHERE EXISTS (
  SELECT 1 FROM "support_messages" AS message
  WHERE message."requestId" = request."id" AND message."authorType" = 'CUSTOMER'
)
AND (
  request."supportReadAt" IS NULL
  OR (
    SELECT max(message."createdAt")
    FROM "support_messages" AS message
    WHERE message."requestId" = request."id" AND message."authorType" = 'CUSTOMER'
  ) > request."supportReadAt"
);
