-- Confirmation emails to enquirers and alert emails to club staff
ALTER TABLE "CrmSettings" ADD COLUMN "ackEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CrmSettings" ADD COLUMN "ackReplyTo" TEXT;
ALTER TABLE "CrmSettings" ADD COLUMN "ackFromEmail" TEXT;
ALTER TABLE "CrmSettings" ADD COLUMN "ackMessage" TEXT;
ALTER TABLE "CrmSettings" ADD COLUMN "alertEmails" TEXT;
ALTER TABLE "CrmSettings" ADD COLUMN "alertEventEmails" TEXT;
