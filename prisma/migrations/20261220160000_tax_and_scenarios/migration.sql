-- Phases C et D : fiscalité (TOB, Reynders, plus-values, intérêts) et scénarios de planification.
-- Migration ADDITIVE uniquement.
-- Retour arrière :
--   DROP TABLE "Scenario"; DROP TABLE "InterestIncome";
--   ALTER TABLE "Transaction" DROP COLUMN "reyndersTax", DROP COLUMN "cgtWithheld";
--   ALTER TABLE "Instrument" DROP COLUMN "tobClass", DROP COLUMN "reyndersApplicable";
ALTER TABLE "Instrument" ADD COLUMN "tobClass" TEXT;
ALTER TABLE "Instrument" ADD COLUMN "reyndersApplicable" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Transaction" ADD COLUMN "reyndersTax" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "Transaction" ADD COLUMN "cgtWithheld" DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE TABLE "InterestIncome" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "incomeYear" INTEGER NOT NULL,
    "institution" TEXT NOT NULL,
    "accountLabel" TEXT,
    "isRegulated" BOOLEAN NOT NULL DEFAULT true,
    "holder" TEXT NOT NULL DEFAULT 'Moi',
    "grossInterest" DOUBLE PRECISION NOT NULL,
    "withholdingTax" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InterestIncome_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "InterestIncome_userId_incomeYear_idx" ON "InterestIncome"("userId", "incomeYear");
ALTER TABLE "InterestIncome" ADD CONSTRAINT "InterestIncome_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Scenario" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Scenario_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Scenario_userId_idx" ON "Scenario"("userId");
ALTER TABLE "Scenario" ADD CONSTRAINT "Scenario_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
