# Fiche fiscale — validation des calculs (revenus 2026, exercice d'imposition 2027)

## Méthode
- Le simulateur officiel Tax-Calc (SPF Finances) est protégé par une vérification anti-robot : il n'a pas été interrogé
  automatiquement. Les profils ci-dessous sont **calculés à la main** à partir des paramètres publiés
  (`prisma/data/03_tax_sheet_parameters.sql`) et vérifiés par `tests/taxEngine.test.ts` (31 tests).
- Pour une comparaison Tax-Calc : saisir le même profil dans Tax-Calc, noter le résultat dans la colonne prévue et
  ajouter l'écart au test correspondant.

## Profils de référence (Flandre, additionnels communaux 7 %)
| # | Profil | Impôt attendu (moteur) | Tax-Calc | Écart |
|---|--------|------------------------|----------|-------|
| 1 | Isolé, 50 000 € bruts, ONSS 6 535 €, précompte 11 000 € | 10 653,72 € → remboursement 346,28 € | à compléter | |
| 2 | Isolé, 20 000 € bruts (avec / sans bonus à l'emploi 600 + 400 €) | 165,90 € / 0 € | à compléter | |
| 3 | Mariés, un revenu 60 000 €, 2 enfants (quotient conjugal 11 780 €) | 7 856,58 € | à compléter | |
| 4 | Profil 1 + épargne-pension 1 050 € (30 %) | 10 316,67 € | à compléter | |
| 5 | Profil 1 + 1 enfant (garde 1 000 €, 100 jours) + dons 500 € | 9 441,95 € | à compléter | |
| 6 | Voiture de société (avantage 3 000 € compris, ONSS estimée) | 10 842,52 € | à compléter | |
| 7 | Indépendant 40 000 € (cotisations 8 000 €, PLCI 1 000 €) | 7 574,53 € + majoration 511,28 € | à compléter | |
| 8 | Profil 1 + dividendes 2 000 € (récupération 249,90 €) | remboursement 596,18 € | à compléter | |
| 9 | Profil 1 + seconde résidence RC 1 000 € | 12 204,15 € | à compléter | |
| 10 | Profil 1 saisi sur 6 mois (projection annuelle) | identique au profil 1 | — | |
| 11 | Actions de l'employeur (avantage déjà sur la fiche de paie) | identique au profil 1 | — | |
| 12 | Précompte immobilier flamand, RC 800 €, additionnels 350 / 1 300 | 1 278,34 € | à compléter | |

## Écarts connus (simplifications, affichées dans « Limites du calcul »)
- Réduction pour revenus de remplacement, crédit d'impôt remboursable pour enfants, bonus logement flamand,
  titres-services flamands, cotisation spéciale de sécurité sociale définitive : non estimés (paramètres non confirmés).
- Répartition fédéral / régional non recalculée.
- Frais forfaitaires des dirigeants d'entreprise et plafond des frais sur loyers professionnels non appliqués.
- Plafond de l'épargne à long terme lié au revenu professionnel non appliqué.

## Salaire mensuel et précompte (22/12/2026)

- Tests : `tests/salary.test.ts` (ONSS 4 000 × 13,07 % = 522,80 ; précompte déduit 4 000 − 522,80 − 2 600 = 877,20 ;
  barème de TEST pour la formule-clé — calcul à la main en commentaire ; aucune valeur réelle de l'annexe III n'est supposée).
- Paramètres `pp.*` et `csss.monthly.single` : créés **sans valeur** (prisma/data/04_withholding_parameters.sql,
  `ON CONFLICT DO NOTHING` : vos saisies ne sont jamais écrasées). Source à utiliser : annexe III AR/CIR 92 publiée au Moniteur belge
  (modifiée en 2026 au 1er janvier, au 1er août et au 1er novembre) ; l'article Securex cité indique seulement l'existence de ces mises à jour.

## Du brut au net (01/01/2027)

`lib/tax/net.ts` calcule un mois de salaire, un 13e mois et un double pécule d'employé, puis l'année entière. Aucun taux dans le code : tout vient de
`prisma/data/07_salary_parameters.sql` (valeur, source, date, statut). Une clé suffixée `#MM` remplace la clé de base à partir de ce mois (l'annexe III a changé
en août et en novembre 2026).

| Contrôle | Référence | Résultat |
|---|---|---|
| Brut 2 232,88 €, isolé, août 2026 | belgian-wage-calculator.vercel.app (exemple affiché) | précompte 120,91 €, net 2 101,17 € : identique |
| Brut 3 000 €, isolé, novembre 2026 | indexo.be, « La formule-clé, pas à pas » | ONSS 281,56 €, précompte 429,40 € : identique |
| 13e mois et pécule, réduction pour enfants | annexe III, n° 53 à 55 | tableaux du texte |

**Différences voulues avec le calculateur** (mis à jour le 04/08/2026) :
- réduction de base et réductions pour enfants en vigueur depuis le 1er novembre 2026 ;
- pas de cotisation de solidarité de 1 % sur le double pécule : elle vise les ouvriers ;
- taux du 13e mois et du pécule choisi d'après le salaire annuel **imposable** (annexe III, n° 53), pas après déduction des frais forfaitaires.

**Ce qui prime** : montants saisis dans le profil fiscal, puis fiches de paie et brut des mois saisis, puis « Votre salaire » pour le reste de l'année.

**Retenu face à l'impôt estimé** : l'impôt de la fiche est réparti entre salaire, 13e mois et pécule selon leur part de l'imposable. Montré seulement quand le
salaire est le seul revenu et la déclaration celle d'une personne.

**Non couvert** : ouvriers (pécule payé par la caisse), revenus 2027 (barème de l'impôt pas encore publié : la page s'ouvre sur 2026 et n'affiche aucun résultat
pour 2027), bonus à l'emploi social 2027 (pas encore publié, signalé), travailleurs frontaliers, chèques-repas et budget mobilité.
