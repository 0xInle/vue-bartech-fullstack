UPDATE "support_requests"
SET "publicNumber" = '__support_resequence__' || "id"::text;

WITH numbered_requests AS (
  SELECT "id", row_number() OVER (ORDER BY "createdAt", "id") AS ordinal
  FROM "support_requests"
)
UPDATE "support_requests" AS request
SET "publicNumber" = lpad(
  numbered_requests.ordinal::text,
  GREATEST(10, length(numbered_requests.ordinal::text)),
  '0'
)
FROM numbered_requests
WHERE request."id" = numbered_requests."id";

SELECT setval(
  '"support_request_public_number_seq"',
  COALESCE(MAX(ordinal), 1),
  COUNT(*) > 0
)
FROM (
  SELECT row_number() OVER (ORDER BY "createdAt", "id") AS ordinal
  FROM "support_requests"
) AS numbered_requests;
