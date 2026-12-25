-- Taxe sur les plus-values sur actifs financiers : dates de la loi (année de revenus 2026, fédéral = région '').
-- Rejouable. Source primaire consultée le 2026-12-25 : Chambre des représentants, DOC 56 1244/008, « Texte adopté par la
-- commission des Finances et du Budget en deuxième lecture » (27/03/2026) ; le texte adopté en séance plénière et soumis
-- à la sanction royale (DOC 56 1244/010, 02/04/2026) le déclare identique. Loi du 6 avril 2026, Moniteur belge du
-- 21 avril 2026 (fiche du dossier 56K1244 sur dekamer.be). Le texte du Moniteur (ejustice) et fin.belgium.be (vérification
-- anti-robot) n'ont pas pu être ouverts.
--   • art. 35 de la loi : « La présente loi produit ses effets le 1er janvier 2026. »
--   • art. 102, § 4 CIR 92 (art. 11 de la loi) : actifs financiers « acquis avant le 1er janvier 2026 » : valeur au
--     31 décembre 2025, pour les actifs cotés « au dernier cours de clôture de l'année 2025 ».
-- Lignes 2026 et 2027 (la loi produit ses effets à partir de 2026, sans date de fin).
-- Valeurs au format AAAAMMJJ (unité « yyyymmdd »).
-- Règles connues mais non calculées : option « valeur d'acquisition démontrée » et option « valeur d'acquisition moyenne »
-- (art. 102, § 4, al. 4 : à la demande du contribuable, cessions jusqu'au 31/12/2030) ; méthode retenue : FIFO.
INSERT INTO "TaxParameter" ("id","key","incomeYear","region","municipality","value","unit","label","sourceLabel","sourceUrl","checkedAt","status","note","effectiveFrom") VALUES
('tp26_cgt_start_date','cgt.start_date',2026,'','',20260101,'yyyymmdd','Plus-values sur actifs financiers : date de début de la taxe','Chambre — DOC 56 1244/008 (texte adopté, identique au texte soumis à la sanction royale 1244/010), art. 35 ; loi du 6 avril 2026 (MB 21/04/2026)','https://www.dekamer.be/FLWB/PDF/56/1244/56K1244008.pdf','2026-12-25','checked','« La présente loi produit ses effets le 1er janvier 2026. »',NULL),
('tp26_cgt_reference_date','cgt.reference_date',2026,'','',20251231,'yyyymmdd','Plus-values : date de la valeur de référence des actifs acquis avant le début de la taxe','Chambre — DOC 56 1244/008 (texte adopté, identique au texte soumis à la sanction royale 1244/010), art. 11 (art. 102, § 4 CIR 92) ; loi du 6 avril 2026 (MB 21/04/2026)','https://www.dekamer.be/FLWB/PDF/56/1244/56K1244008.pdf','2026-12-25','checked','Actifs cotés : « au dernier cours de clôture de l''année 2025 ». Option du contribuable (cessions jusqu''au 31/12/2030) : valeur d''acquisition démontrée, éventuellement moyenne — non calculée.',NULL),
('tp27_cgt_start_date','cgt.start_date',2027,'','',20260101,'yyyymmdd','Plus-values sur actifs financiers : date de début de la taxe','Chambre — DOC 56 1244/008 (texte adopté, identique au texte soumis à la sanction royale 1244/010), art. 35 ; loi du 6 avril 2026 (MB 21/04/2026)','https://www.dekamer.be/FLWB/PDF/56/1244/56K1244008.pdf','2026-12-25','checked','Mêmes dates pour l''année de revenus 2027 : la loi n''a pas de terme. « La présente loi produit ses effets le 1er janvier 2026. »',NULL),
('tp27_cgt_reference_date','cgt.reference_date',2027,'','',20251231,'yyyymmdd','Plus-values : date de la valeur de référence des actifs acquis avant le début de la taxe','Chambre — DOC 56 1244/008 (texte adopté, identique au texte soumis à la sanction royale 1244/010), art. 11 (art. 102, § 4 CIR 92) ; loi du 6 avril 2026 (MB 21/04/2026)','https://www.dekamer.be/FLWB/PDF/56/1244/56K1244008.pdf','2026-12-25','checked','Mêmes dates pour l''année de revenus 2027 : la loi n''a pas de terme. Actifs cotés : « au dernier cours de clôture de l''année 2025 ». Option du contribuable (cessions jusqu''au 31/12/2030) : valeur d''acquisition démontrée, éventuellement moyenne — non calculée.',NULL)
ON CONFLICT ("key","incomeYear","region","municipality") DO UPDATE SET
  "value" = EXCLUDED."value", "unit" = EXCLUDED."unit", "label" = EXCLUDED."label",
  "sourceLabel" = EXCLUDED."sourceLabel", "sourceUrl" = EXCLUDED."sourceUrl",
  "checkedAt" = EXCLUDED."checkedAt", "status" = EXCLUDED."status", "note" = EXCLUDED."note",
  "effectiveFrom" = EXCLUDED."effectiveFrom";
