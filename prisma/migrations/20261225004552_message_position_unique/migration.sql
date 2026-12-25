-- DropIndex
DROP INDEX "Message_chatId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "Message_chatId_position_key" ON "Message"("chatId", "position");

