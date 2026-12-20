-- Préférences d'interface par utilisateur (disposition de la Vue d'ensemble, parcours de démarrage).
-- Migration additive : aucune donnée existante n'est modifiée.
-- Retour arrière : ALTER TABLE "User" DROP COLUMN "preferences";
ALTER TABLE "User" ADD COLUMN "preferences" JSONB;
