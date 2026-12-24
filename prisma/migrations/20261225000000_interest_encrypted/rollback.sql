-- ATTENTION : les lignes déjà chiffrées n'ont plus de valeurs en clair. Avant ce retour arrière, les
-- déchiffrer (lib/server/interestStore.ts openInterest) et réécrire les colonnes en clair ; sinon le
-- retour échoue (NOT NULL) plutôt que de perdre des données en silence.
ALTER TABLE "InterestIncome" ALTER COLUMN "institution" SET NOT NULL;
ALTER TABLE "InterestIncome" ALTER COLUMN "holder" SET NOT NULL;
ALTER TABLE "InterestIncome" ALTER COLUMN "grossInterest" SET NOT NULL;
ALTER TABLE "InterestIncome" ALTER COLUMN "withholdingTax" SET NOT NULL;
ALTER TABLE "InterestIncome" DROP COLUMN IF EXISTS "dataEnc";
