-- Annulation du planificateur (les dépenses prévues non payées sont perdues ; les paiements restent dans DayEntry).
DROP TABLE IF EXISTS "PlannedItem";
ALTER TABLE "Goal" DROP COLUMN IF EXISTS "contributionDay";
ALTER TABLE "Goal" DROP COLUMN IF EXISTS "contributionOverrides";
