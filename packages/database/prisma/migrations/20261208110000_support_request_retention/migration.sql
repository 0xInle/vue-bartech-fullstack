CREATE TABLE "support_request_retention_outbox" (
    "id" UUID NOT NULL,
    "objectKey" TEXT NOT NULL,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_request_retention_outbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "support_request_retention_outbox_object_key" ON "support_request_retention_outbox"("objectKey");
CREATE INDEX "support_request_retention_outbox_pending_idx" ON "support_request_retention_outbox"("deliveredAt", "nextAttemptAt");
CREATE INDEX "support_requests_retention_order_idx" ON "support_requests"("createdAt", "id");
