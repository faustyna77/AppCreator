-- AlterTable
ALTER TABLE "Chat" ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "publishedCommitSha" TEXT,
ADD COLUMN     "publishedDeploymentId" TEXT,
ADD COLUMN     "publishedMessageId" TEXT,
ADD COLUMN     "publishedRepo" TEXT,
ADD COLUMN     "publishedUrl" TEXT,
ADD COLUMN     "vercelProjectId" TEXT;

