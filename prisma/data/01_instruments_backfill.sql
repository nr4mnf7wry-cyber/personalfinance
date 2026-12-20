-- Reprise des transactions existantes : un instrument par (utilisateur, ticker).
-- Rejouable : n'insère que ce qui manque, ne relie que les transactions sans instrument.
-- Le type reste « à classer » (unclassified) : l'utilisateur le précise (ETF, fonds, action...).
INSERT INTO "Instrument" ("id", "userId", "ticker", "name", "type", "currency", "priceSource", "priceFrequency")
SELECT 'ins_' || md5(t."userId" || '|' || t."ticker"),
       t."userId",
       t."ticker",
       COALESCE(MAX(t."label"), t."ticker"),
       'unclassified',
       (ARRAY_AGG(t."currency" ORDER BY t."date"))[1],
       'market',
       'live'
FROM "Transaction" t
GROUP BY t."userId", t."ticker"
ON CONFLICT ("userId", "ticker") DO NOTHING;

UPDATE "Transaction" t
SET "instrumentId" = i."id"
FROM "Instrument" i
WHERE t."instrumentId" IS NULL AND i."userId" = t."userId" AND i."ticker" = t."ticker";
