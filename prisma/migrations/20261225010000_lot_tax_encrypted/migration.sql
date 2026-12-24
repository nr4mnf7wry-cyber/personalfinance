-- Données fiscales de paie des lots chiffrées : document JSON chiffré (AES-256-GCM, lib/server/crypto.ts v2,
-- contexte « Transaction:<userId>:lotTax ») dans "lotTaxEnc" : avantage imposable, année de revenus, retenue via la paie.
-- ADDITIVE : nouvelle colonne facultative ; les colonnes en clair (déjà facultatives) sont conservées et vidées
-- ligne par ligne quand la ligne est chiffrée (écriture ou première lecture). Aucune donnée supprimée par cette migration.
-- Annulation : rollback.sql dans ce dossier.
ALTER TABLE "Transaction" ADD COLUMN "lotTaxEnc" TEXT;
