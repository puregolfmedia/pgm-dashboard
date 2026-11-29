-- Organic social and brand search settings. Adds two columns; nothing existing changes.
ALTER TABLE "DataSourceConfig" ADD COLUMN "metaPageId" TEXT;
ALTER TABLE "DataSourceConfig" ADD COLUMN "brandTerms" TEXT;
