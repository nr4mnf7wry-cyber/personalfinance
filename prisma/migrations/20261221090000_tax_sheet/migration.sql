-- Fiche fiscale complète. Migration ADDITIVE : aucune donnée existante n'est modifiée.
--  - TaxParameter : commune + date d'effet (les lignes existantes reçoivent commune '' et date NULL).
--  - Nouvelles tables : profil fiscal (document chiffré par personne et par année), historique des
--    calculs (résultat chiffré), scénarios (chiffrés), statut des opportunités.
--
-- Plan de retour arrière (rollback) :
--   DROP TABLE "TaxOpportunityState"; DROP TABLE "TaxScenario"; DROP TABLE "TaxCalculationRun"; DROP TABLE "TaxProfile";
--   DROP INDEX "TaxParameter_key_incomeYear_region_municipality_key";
--   DELETE FROM "TaxParameter" WHERE "municipality" <> '';
--   CREATE UNIQUE INDEX "TaxParameter_key_incomeYear_region_key" ON "TaxParameter"("key", "incomeYear", "region");
--   ALTER TABLE "TaxParameter" DROP COLUMN "municipality", DROP COLUMN "effectiveFrom";
--   (puis remettre ON CONFLICT ("key","incomeYear","region") dans prisma/data/02_tax_parameters.sql
--    et supprimer prisma/data/03_tax_sheet_parameters.sql)
--   DELETE FROM "_prisma_migrations" WHERE migration_name = '20261221090000_tax_sheet';

ALTER TABLE "TaxParameter" ADD COLUMN "municipality" TEXT NOT NULL DEFAULT '';
ALTER TABLE "TaxParameter" ADD COLUMN "effectiveFrom" TIMESTAMP(3);
DROP INDEX "TaxParameter_key_incomeYear_region_key";
CREATE UNIQUE INDEX "TaxParameter_key_incomeYear_region_municipality_key" ON "TaxParameter"("key", "incomeYear", "region", "municipality");

CREATE TABLE "TaxProfile" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "incomeYear" INTEGER NOT NULL,
  "dataEnc" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TaxProfile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TaxProfile_userId_incomeYear_key" ON "TaxProfile"("userId", "incomeYear");
ALTER TABLE "TaxProfile" ADD CONSTRAINT "TaxProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TaxCalculationRun" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "incomeYear" INTEGER NOT NULL,
  "inputHash" TEXT NOT NULL,
  "resultEnc" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TaxCalculationRun_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TaxCalculationRun_userId_incomeYear_createdAt_idx" ON "TaxCalculationRun"("userId", "incomeYear", "createdAt");
ALTER TABLE "TaxCalculationRun" ADD CONSTRAINT "TaxCalculationRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TaxScenario" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "incomeYear" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "overridesEnc" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TaxScenario_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TaxScenario_userId_incomeYear_idx" ON "TaxScenario"("userId", "incomeYear");
ALTER TABLE "TaxScenario" ADD CONSTRAINT "TaxScenario_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TaxOpportunityState" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "incomeYear" INTEGER NOT NULL,
  "key" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TaxOpportunityState_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TaxOpportunityState_userId_incomeYear_key_key" ON "TaxOpportunityState"("userId", "incomeYear", "key");
ALTER TABLE "TaxOpportunityState" ADD CONSTRAINT "TaxOpportunityState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
