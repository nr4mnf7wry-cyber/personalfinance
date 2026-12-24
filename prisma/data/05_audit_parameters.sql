-- Règles fiscales sorties du code lors de l'audit (décembre 2026) : année de revenus 2026, région Flandre.
-- Rejouable. Source officielle consultée le 2026-12-24 : vlaanderen.be (Vlaamse Belastingdienst), page « Belastingvermindering
-- voor de enige en eigen woning (woonbonus) » : « Voor leningen vanaf 1 januari 2020 is er geen belastingvermindering meer » ;
-- « Voor hypothecaire leningen aangegaan vanaf 1 januari 2016 tot en met 31 december 2019 werd de Vlaamse woonbonus omgevormd »
-- (geïntegreerde woonbonus). Valeur = première année de contrat du nouveau régime.
-- Règles restées dans le code faute de source officielle consultable (fin.belgium.be protégé par une vérification anti-robot,
-- texte du Moniteur non retrouvé) : début de la taxe sur les plus-values (2026), valeur de référence au 31/12/2025,
-- tolérance de date du cours de référence, régime « avant 2016 » hors Flandre. Voir les commentaires TODO du code.
INSERT INTO "TaxParameter" ("id","key","incomeYear","region","municipality","value","unit","label","sourceLabel","sourceUrl","checkedAt","status","note","effectiveFrom") VALUES
('tp26_vl_woonbonus_end_year','vl.woonbonus.end_year',2026,'VL','',2020,'year','Bonus logement flamand : prêts conclus à partir de cette année sans réduction','Vlaanderen.be — Belastingvermindering voor de enige en eigen woning (woonbonus)','https://www.vlaanderen.be/belastingvermindering-voor-de-enige-en-eigen-woning-woonbonus','2026-12-24','checked','« Voor leningen vanaf 1 januari 2020 is er geen belastingvermindering meer. »',NULL),
('tp26_vl_woonbonus_integrated_from_year','vl.woonbonus.integrated_from_year',2026,'VL','',2016,'year','Bonus logement flamand : prêts conclus à partir de cette année sous le régime intégré (avant : ancien régime, épargne à long terme distincte)','Vlaanderen.be — Belastingvermindering voor de enige en eigen woning (woonbonus)','https://www.vlaanderen.be/belastingvermindering-voor-de-enige-en-eigen-woning-woonbonus','2026-12-24','checked','Prêts du 01/01/2016 au 31/12/2019 : geïntegreerde woonbonus.',NULL)
ON CONFLICT ("key","incomeYear","region","municipality") DO UPDATE SET
  "value" = EXCLUDED."value", "unit" = EXCLUDED."unit", "label" = EXCLUDED."label",
  "sourceLabel" = EXCLUDED."sourceLabel", "sourceUrl" = EXCLUDED."sourceUrl",
  "checkedAt" = EXCLUDED."checkedAt", "status" = EXCLUDED."status", "note" = EXCLUDED."note",
  "effectiveFrom" = EXCLUDED."effectiveFrom";
