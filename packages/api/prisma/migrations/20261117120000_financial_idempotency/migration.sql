-- Nullable fields preserve all existing rows; new API creates require a key.
ALTER TABLE "Transaction"
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "idempotencyRequestHash" TEXT;

ALTER TABLE "WalletTransfer"
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "idempotencyRequestHash" TEXT;

CREATE UNIQUE INDEX "Transaction_userId_idempotencyKey_key"
  ON "Transaction"("userId", "idempotencyKey");

CREATE UNIQUE INDEX "WalletTransfer_userId_idempotencyKey_key"
  ON "WalletTransfer"("userId", "idempotencyKey");
