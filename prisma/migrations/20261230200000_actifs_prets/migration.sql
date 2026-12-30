-- Actifs : type, évolution annuelle, part détenue ; prêt relié à l'actif qu'il finance. Ajouts seulement, aucune donnée modifiée.
ALTER TABLE "PrivateInvestment" ADD COLUMN "kind" TEXT;
ALTER TABLE "PrivateInvestment" ADD COLUMN "evolutionPct" DOUBLE PRECISION;
ALTER TABLE "PrivateInvestment" ADD COLUMN "ownershipPct" DOUBLE PRECISION NOT NULL DEFAULT 100;
ALTER TABLE "Debt" ADD COLUMN "assetId" TEXT;
CREATE INDEX "Debt_assetId_idx" ON "Debt"("assetId");
ALTER TABLE "Debt" ADD CONSTRAINT "Debt_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "PrivateInvestment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
