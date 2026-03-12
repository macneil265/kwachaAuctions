-- AlterTable
ALTER TABLE "users" ADD COLUMN     "suspended_until" TIMESTAMPTZ(6),
ADD COLUMN     "suspension_reason" TEXT;
