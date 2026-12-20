-- Actions de l'employeur : suivi par lot. Migration ADDITIVE : les transactions existantes
-- deviennent des lots « purchase » (achat avec son propre argent) et restent inchangées.
--
-- Plan de retour arrière (rollback) :
--   ALTER TABLE "Transaction" DROP COLUMN "acquisitionType", DROP COLUMN "grantDate", DROP COLUMN "lockUntil",
--     DROP COLUMN "fmvAtAcquisition", DROP COLUMN "planName", DROP COLUMN "employer", DROP COLUMN "lotStatus",
--     DROP COLUMN "taxableBenefit", DROP COLUMN "benefitTaxYear", DROP COLUMN "payrollTaxWithheld";
--   ALTER TABLE "Instrument" DROP COLUMN "isEmployer", DROP COLUMN "lotMethod";
--   DELETE FROM "_prisma_migrations" WHERE migration_name = '20261220190000_employer_equity';

ALTER TABLE "Transaction" ADD COLUMN "acquisitionType" TEXT NOT NULL DEFAULT 'purchase';
ALTER TABLE "Transaction" ADD COLUMN "grantDate" TIMESTAMP(3);
ALTER TABLE "Transaction" ADD COLUMN "lockUntil" TIMESTAMP(3);
ALTER TABLE "Transaction" ADD COLUMN "fmvAtAcquisition" DOUBLE PRECISION;
ALTER TABLE "Transaction" ADD COLUMN "planName" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "employer" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "lotStatus" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "taxableBenefit" DOUBLE PRECISION;
ALTER TABLE "Transaction" ADD COLUMN "benefitTaxYear" INTEGER;
ALTER TABLE "Transaction" ADD COLUMN "payrollTaxWithheld" DOUBLE PRECISION;

ALTER TABLE "Instrument" ADD COLUMN "isEmployer" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Instrument" ADD COLUMN "lotMethod" TEXT NOT NULL DEFAULT 'fifo';
