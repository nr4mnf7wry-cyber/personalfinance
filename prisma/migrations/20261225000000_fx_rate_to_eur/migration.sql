-- Taux de change historique figé sur chaque transaction et dividende (taux BCE du jour de l'opération).
-- ADDITIVE : colonnes nullables, aucune donnée existante modifiée. Les lignes existantes restent à NULL
-- (le calcul utilise alors le taux du jour) jusqu'au rattrapage POST /api/transactions/fx-backfill.
-- Annulation : rollback.sql dans ce dossier.
ALTER TABLE "Transaction" ADD COLUMN "fxRateToEur" DOUBLE PRECISION;
ALTER TABLE "Dividend" ADD COLUMN "fxRateToEur" DOUBLE PRECISION;
