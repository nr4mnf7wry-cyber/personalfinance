-- Compte à deux créé avec une personne sans aucun compte ni solde (compte neuf) : le total de chaque mois passé avait été rendu
-- inconnu. Il redevient celui de l'autre personne, tel qu'il est toujours dans son compte d'origine, et seulement si le détail
-- par compte du mois n'a pas changé depuis. Aucune autre ligne n'est touchée ; les comptes d'origine ne sont pas modifiés.
UPDATE "MonthBalance" s
SET "endBalance" = o."endBalance",
    "startBalance" = COALESCE(s."startBalance", o."startBalance"),
    "confirmedAt" = COALESCE(s."confirmedAt", o."confirmedAt")
FROM "Household" h, "User" neuf, "User" autre, "MonthBalance" o
WHERE s."userId" = h."spaceUserId"
  AND s."endBalance" IS NULL
  AND jsonb_typeof(s."accountBalances") = 'object'
  AND neuf."spaceId" = h."spaceUserId" AND autre."spaceId" = h."spaceUserId" AND neuf.id <> autre.id
  AND NOT EXISTS (SELECT 1 FROM "BankAccount" a WHERE a."userId" = neuf.id)
  AND NOT EXISTS (SELECT 1 FROM "MonthBalance" b WHERE b."userId" = neuf.id AND (b."endBalance" IS NOT NULL OR jsonb_typeof(b."accountBalances") = 'object'))
  AND o."userId" = autre.id AND o.year = s.year AND o.month = s.month AND o."endBalance" IS NOT NULL
  AND ABS(o."endBalance" - (SELECT COALESCE(SUM(v::numeric), 0) FROM jsonb_each_text(CASE WHEN jsonb_typeof(s."accountBalances") = 'object' THEN s."accountBalances" ELSE '{}'::jsonb END) AS e(k, v) WHERE v ~ '^-?[0-9.]+$')) < 0.01;
