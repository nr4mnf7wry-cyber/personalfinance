-- ATTENTION : les lignes déjà chiffrées n'ont plus de valeurs en clair. Avant ce retour arrière, les
-- déchiffrer (lib/server/lotTaxStore.ts readLotTax) et réécrire "taxableBenefit", "benefitTaxYear" et
-- "payrollTaxWithheld" ; sinon ces valeurs seraient perdues. Le retour refuse de s'exécuter tant qu'il en reste.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Transaction" WHERE "lotTaxEnc" IS NOT NULL) THEN
    RAISE EXCEPTION 'Transaction.lotTaxEnc contient encore des données chiffrées : les déchiffrer avant le retour arrière';
  END IF;
END $$;
ALTER TABLE "Transaction" DROP COLUMN IF EXISTS "lotTaxEnc";
