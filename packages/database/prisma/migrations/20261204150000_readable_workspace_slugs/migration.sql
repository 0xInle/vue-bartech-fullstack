ALTER TABLE "companies" ADD COLUMN "slug" TEXT;
ALTER TABLE "venues" ADD COLUMN "slug" TEXT;

WITH normalized AS (
  SELECT
    "id",
    trim(both '-' FROM regexp_replace(
      regexp_replace(
        translate(
          replace(lower("name"), 'ё', 'yo'),
          'абвгдежзийклмнопрстуфхцчшщъыьэюя',
          'abvgdejziyklmnoprstufhccss_y_eua'
        ),
        '[^a-z0-9]+', '-', 'g'
      ),
      '-+', '-', 'g'
    )) AS base_slug
  FROM "companies"
), candidates AS (
  SELECT
    "id",
    COALESCE(NULLIF(base_slug, ''), 'company') AS base_slug,
    count(*) OVER (PARTITION BY COALESCE(NULLIF(base_slug, ''), 'company')) AS collisions
  FROM normalized
), resolved AS (
  SELECT
    "id",
    base_slug,
    collisions,
    left(replace("id"::text, '-', ''), 8) AS short_id,
    count(*) OVER (
      PARTITION BY base_slug, left(replace("id"::text, '-', ''), 8)
    ) AS short_id_collisions
  FROM candidates
)
UPDATE "companies" AS company
SET "slug" = CASE
  WHEN candidate.collisions = 1 THEN candidate.base_slug
  WHEN candidate.short_id_collisions = 1 THEN candidate.base_slug || '~' || candidate.short_id
  ELSE candidate.base_slug || '~' || replace(company."id"::text, '-', '')
END
FROM resolved AS candidate
WHERE candidate."id" = company."id";

WITH normalized AS (
  SELECT
    "id",
    "companyId",
    trim(both '-' FROM regexp_replace(
      regexp_replace(
        translate(
          replace(lower("name"), 'ё', 'yo'),
          'абвгдежзийклмнопрстуфхцчшщъыьэюя',
          'abvgdejziyklmnoprstufhccss_y_eua'
        ),
        '[^a-z0-9]+', '-', 'g'
      ),
      '-+', '-', 'g'
    )) AS base_slug
  FROM "venues"
), candidates AS (
  SELECT
    "id",
    "companyId",
    COALESCE(NULLIF(base_slug, ''), 'venue') AS base_slug,
    count(*) OVER (PARTITION BY "companyId", COALESCE(NULLIF(base_slug, ''), 'venue')) AS collisions
  FROM normalized
), resolved AS (
  SELECT
    "id",
    "companyId",
    base_slug,
    collisions,
    left(replace("id"::text, '-', ''), 8) AS short_id,
    count(*) OVER (
      PARTITION BY "companyId", base_slug, left(replace("id"::text, '-', ''), 8)
    ) AS short_id_collisions
  FROM candidates
)
UPDATE "venues" AS venue
SET "slug" = CASE
  WHEN candidate.collisions = 1 THEN candidate.base_slug
  WHEN candidate.short_id_collisions = 1 THEN candidate.base_slug || '~' || candidate.short_id
  ELSE candidate.base_slug || '~' || replace(venue."id"::text, '-', '')
END
FROM resolved AS candidate
WHERE candidate."id" = venue."id";

ALTER TABLE "companies" ALTER COLUMN "slug" SET NOT NULL;
ALTER TABLE "venues" ALTER COLUMN "slug" SET NOT NULL;

CREATE UNIQUE INDEX "companies_slug_key" ON "companies"("slug");
CREATE UNIQUE INDEX "venues_company_slug_key" ON "venues"("companyId", "slug");

CREATE TABLE "company_slug_aliases" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL,
  "slug" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "company_slug_aliases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "company_slug_aliases_company_id_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "company_slug_aliases_slug_key" ON "company_slug_aliases"("slug");
CREATE INDEX "company_slug_aliases_company_id_idx" ON "company_slug_aliases"("companyId");

CREATE TABLE "venue_slug_aliases" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL,
  "venueId" UUID NOT NULL,
  "slug" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "venue_slug_aliases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "venue_slug_aliases_venue_company_fkey" FOREIGN KEY ("venueId", "companyId") REFERENCES "venues"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "venue_slug_aliases_company_slug_key" ON "venue_slug_aliases"("companyId", "slug");
CREATE INDEX "venue_slug_aliases_venue_company_idx" ON "venue_slug_aliases"("venueId", "companyId");
