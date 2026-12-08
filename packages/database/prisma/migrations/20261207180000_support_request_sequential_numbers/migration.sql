CREATE SEQUENCE "support_request_public_number_seq" AS BIGINT START WITH 1 INCREMENT BY 1;

WITH numbered_requests AS (
  SELECT "id", row_number() OVER (ORDER BY "createdAt", "id") AS ordinal
  FROM "support_requests"
)
UPDATE "support_requests" AS request
SET "publicNumber" = lpad(
  numbered_requests.ordinal::text,
  GREATEST(8, length(numbered_requests.ordinal::text)),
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
