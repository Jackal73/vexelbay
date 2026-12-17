-- Keep the oldest store linked to each merchant and preserve duplicate stores
-- without an owner before enforcing one store per merchant.
WITH ranked_stores AS (
    SELECT
        "id",
        ROW_NUMBER() OVER (
            PARTITION BY "merchant_id"
            ORDER BY "created_at" ASC NULLS LAST, "id" ASC
        ) AS duplicate_rank
    FROM "stores"
    WHERE "merchant_id" IS NOT NULL
)
UPDATE "stores"
SET "merchant_id" = NULL
FROM ranked_stores
WHERE "stores"."id" = ranked_stores."id"
  AND ranked_stores.duplicate_rank > 1;

-- CreateIndex
CREATE UNIQUE INDEX "stores_merchant_id_key" ON "stores"("merchant_id");