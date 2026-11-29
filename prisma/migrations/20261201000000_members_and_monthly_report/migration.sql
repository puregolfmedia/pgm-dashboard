-- Member page words and the monthly report email. Adds four columns; nothing existing changes.
ALTER TABLE "DataSourceConfig" ADD COLUMN "memberPageWords" TEXT;
ALTER TABLE "DataSourceConfig" ADD COLUMN "reportEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DataSourceConfig" ADD COLUMN "reportRecipients" TEXT;
ALTER TABLE "DataSourceConfig" ADD COLUMN "reportLastSentFor" TEXT;
