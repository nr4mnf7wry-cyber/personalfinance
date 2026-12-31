-- Aperçu à deux : les cours ne sont plus recopiés, l'aperçu les lit dans les deux comptes (titre de l'aperçu → titres d'origine).
ALTER TABLE "Household" ADD COLUMN IF NOT EXISTS "previewTitles" JSONB;
-- Clés étrangères sans index : effacer un compte copié relisait des tables entières.
CREATE INDEX IF NOT EXISTS "Transaction_instrumentId_idx" ON "Transaction"("instrumentId");
CREATE INDEX IF NOT EXISTS "Dividend_instrumentId_idx" ON "Dividend"("instrumentId");
CREATE INDEX IF NOT EXISTS "User_householdId_idx" ON "User"("householdId");
