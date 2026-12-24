-- Plan unifié : sources des objectifs (montant actuel calculé à partir de comptes, placements, épargne-pension ou épargne totale).
-- ADDITIVE. Les montants « saisis à la main » existants (currentAmount) sont conservés tels quels (archive) ; l'interface ne les
-- propose plus. Annulation : rollback.sql dans ce dossier.
ALTER TABLE "Goal" ADD COLUMN "sources" JSONB;
