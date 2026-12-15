-- Ключ отправки (PR #223). Колонки новые и пустые, но prisma db push
-- без --accept-data-loss не добавляет уникальный индекс сам. Создаём
-- их заранее под теми же именами, что выбрал бы Prisma; повтор безопасен.
ALTER TABLE "Request" ADD COLUMN IF NOT EXISTS "clientKey" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Request_clientKey_key" ON "Request"("clientKey");
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "clientKey" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Order_clientKey_key" ON "Order"("clientKey");
