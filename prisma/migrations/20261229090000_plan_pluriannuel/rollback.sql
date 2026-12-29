-- Annulation du plan pluriannuel : les versions, hypothèses, événements de vie et réglages du plan sont perdus.
-- Aucune autre donnée n'est touchée. Les réglages de partage « plan » éventuels sont retirés (le module n'existe plus).
DROP TABLE IF EXISTS "PlanCell";
DROP TABLE IF EXISTS "PlanLine";
DROP TABLE IF EXISTS "PlanVersion";
DROP TABLE IF EXISTS "PlanDriver";
DROP TABLE IF EXISTS "LifeEvent";
DROP TABLE IF EXISTS "PlanSettings";
DELETE FROM "SharingSetting" WHERE "module" = 'plan';
