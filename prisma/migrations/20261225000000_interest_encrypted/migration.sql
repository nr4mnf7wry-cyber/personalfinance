-- Intérêts déclarés chiffrés : document JSON chiffré (AES-256-GCM, lib/server/crypto.ts v2) dans "dataEnc".
-- ADDITIVE : nouvelle colonne facultative ; les colonnes en clair deviennent facultatives (vidées ligne par
-- ligne quand la ligne est chiffrée à la première lecture). Aucune donnée supprimée par cette migration.
-- Annulation : rollback.sql dans ce dossier.
ALTER TABLE "InterestIncome" ADD COLUMN "dataEnc" TEXT;
ALTER TABLE "InterestIncome" ALTER COLUMN "institution" DROP NOT NULL;
ALTER TABLE "InterestIncome" ALTER COLUMN "holder" DROP NOT NULL;
ALTER TABLE "InterestIncome" ALTER COLUMN "grossInterest" DROP NOT NULL;
ALTER TABLE "InterestIncome" ALTER COLUMN "withholdingTax" DROP NOT NULL;
