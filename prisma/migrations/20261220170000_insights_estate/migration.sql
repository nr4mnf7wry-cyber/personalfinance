-- Phases E et F : signaux, revues mensuelles, inventaire successoral et bénéficiaires.
-- Migration ADDITIVE uniquement.
-- Retour arrière : DROP TABLE "Beneficiary"; DROP TABLE "EstateAsset"; DROP TABLE "MonthlyReview"; DROP TABLE "InsightState";
CREATE TABLE "InsightState" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ruleKey" TEXT NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "snoozedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InsightState_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "InsightState_userId_ruleKey_subjectKey_key" ON "InsightState"("userId", "ruleKey", "subjectKey");
ALTER TABLE "InsightState" ADD CONSTRAINT "InsightState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MonthlyReview" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "content" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MonthlyReview_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MonthlyReview_userId_year_month_key" ON "MonthlyReview"("userId", "year", "month");
ALTER TABLE "MonthlyReview" ADD CONSTRAINT "MonthlyReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EstateAsset" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "institution" TEXT,
    "linkedType" TEXT,
    "linkedId" TEXT,
    "valueEstimate" DOUBLE PRECISION,
    "ownershipType" TEXT NOT NULL DEFAULT 'full',
    "ownershipPct" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "coOwnersEnc" TEXT,
    "contactEnc" TEXT,
    "documentLocationEnc" TEXT,
    "notesEnc" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EstateAsset_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EstateAsset_userId_idx" ON "EstateAsset"("userId");
ALTER TABLE "EstateAsset" ADD CONSTRAINT "EstateAsset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Beneficiary" (
    "id" TEXT NOT NULL,
    "estateAssetId" TEXT NOT NULL,
    "nameEnc" TEXT NOT NULL,
    "relationEnc" TEXT,
    "sharePct" DOUBLE PRECISION,
    "rank" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Beneficiary_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Beneficiary_estateAssetId_idx" ON "Beneficiary"("estateAssetId");
ALTER TABLE "Beneficiary" ADD CONSTRAINT "Beneficiary_estateAssetId_fkey" FOREIGN KEY ("estateAssetId") REFERENCES "EstateAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
