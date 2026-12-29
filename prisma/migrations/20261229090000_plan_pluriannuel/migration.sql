-- Plan pluriannuel : versions du plan, lignes, cellules (référence / chiffre de l'utilisateur), hypothèses par année de plan,
-- événements de vie, hypothèses de planification. ADDITIVE : aucune table ni donnée existante n'est modifiée.
-- Le module de partage « plan » n'ajoute aucune colonne (SharingSetting.module est un texte ; défaut : privé).
-- Annulation : rollback.sql dans ce dossier.

CREATE TABLE "PlanVersion" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "label" TEXT NOT NULL, "type" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'draft',
  "baseYear" INTEGER NOT NULL, "horizon" INTEGER NOT NULL, "asOfYear" INTEGER NOT NULL, "asOfMonth" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "settingsSnapshot" JSONB NOT NULL, "checks" JSONB,
  CONSTRAINT "PlanVersion_pkey" PRIMARY KEY ("id"));
CREATE INDEX "PlanVersion_userId_idx" ON "PlanVersion"("userId");
CREATE INDEX "PlanVersion_userId_baseYear_status_idx" ON "PlanVersion"("userId", "baseYear", "status");
ALTER TABLE "PlanVersion" ADD CONSTRAINT "PlanVersion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PlanLine" (
  "id" TEXT NOT NULL, "versionId" TEXT NOT NULL, "key" TEXT NOT NULL, "group" TEXT NOT NULL, "label" TEXT NOT NULL,
  "parentKey" TEXT, "pillar" TEXT, "person" TEXT, "method" TEXT NOT NULL, "methodOverridden" BOOLEAN NOT NULL DEFAULT false,
  "phasing" JSONB NOT NULL, "sourceKind" TEXT NOT NULL, "sourceId" TEXT, "order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "PlanLine_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "PlanLine_versionId_key_key" ON "PlanLine"("versionId", "key");
CREATE INDEX "PlanLine_versionId_idx" ON "PlanLine"("versionId");
ALTER TABLE "PlanLine" ADD CONSTRAINT "PlanLine_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "PlanVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PlanCell" (
  "id" TEXT NOT NULL, "lineId" TEXT NOT NULL, "year" INTEGER NOT NULL, "refValue" DOUBLE PRECISION, "userValue" DOUBLE PRECISION,
  "overridden" BOOLEAN NOT NULL DEFAULT false, "note" TEXT, "baseRefAtOverride" DOUBLE PRECISION, "months" JSONB,
  CONSTRAINT "PlanCell_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "PlanCell_lineId_year_key" ON "PlanCell"("lineId", "year");
ALTER TABLE "PlanCell" ADD CONSTRAINT "PlanCell_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "PlanLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PlanDriver" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "planYear" INTEGER NOT NULL, "type" TEXT NOT NULL, "year" INTEGER NOT NULL,
  "value" DOUBLE PRECISION, "month" INTEGER, "target" TEXT, "sourceLabel" TEXT, "sourceUrl" TEXT, "sourceDate" TEXT,
  CONSTRAINT "PlanDriver_pkey" PRIMARY KEY ("id"));
CREATE INDEX "PlanDriver_userId_planYear_idx" ON "PlanDriver"("userId", "planYear");
ALTER TABLE "PlanDriver" ADD CONSTRAINT "PlanDriver_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "LifeEvent" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "date" TEXT NOT NULL, "label" TEXT NOT NULL, "effects" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LifeEvent_pkey" PRIMARY KEY ("id"));
CREATE INDEX "LifeEvent_userId_idx" ON "LifeEvent"("userId");
ALTER TABLE "LifeEvent" ADD CONSTRAINT "LifeEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PlanSettings" ("userId" TEXT NOT NULL, "data" JSONB NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL);
CREATE UNIQUE INDEX "PlanSettings_userId_key" ON "PlanSettings"("userId");
ALTER TABLE "PlanSettings" ADD CONSTRAINT "PlanSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
