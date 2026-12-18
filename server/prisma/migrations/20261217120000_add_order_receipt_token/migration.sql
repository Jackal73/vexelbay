ALTER TABLE "orders" ADD COLUMN "receipt_token" VARCHAR(64);

UPDATE "orders"
SET "receipt_token" = gen_random_uuid()::text
WHERE "receipt_token" IS NULL;

ALTER TABLE "orders" ALTER COLUMN "receipt_token" SET NOT NULL;

CREATE UNIQUE INDEX "orders_receipt_token_key" ON "orders"("receipt_token");