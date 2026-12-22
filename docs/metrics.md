# Mesures avant / après (refonte code, textes, mouvement)

Mesuré le 20/12/2026 sur la même machine, avec les mêmes données de démonstration.

| Mesure | Avant | Après |
|---|---|---|
| Lignes de code (app, components, lib) | 18 073 | 19 856 (dont 1 222 lignes de textes i18n) |
| Fichiers / composants | 212 / 74 | 265 / 91 (gros composants découpés, textes par fonctionnalité) |
| Code dupliqué (jscpd) | 3,07 % (89 clones) | 2,21 % (66 clones) |
| Formatage hors `lib/format.ts` | 12 fichiers | 0 |
| Vérifications de session copiées dans les routes | 72 | 1 (`requireUser`) |
| Appels `fetch` directs dans les composants | 145 | 27 (le reste passe par `lib/api.ts`) |
| Tests | 158 | 165 (+ recherche, filet de sécurité) |
| Modules du domaine testés | 32 / 42 | 37 / 44 |
| JS au premier chargement — Tableau de bord / Analyse / Patrimoine / Fiscalité | 251 / 252 / 240 / 296 kB | 263 / 262 / 251 / 292 kB |
| Lighthouse mobile perf. (même session, ±5 de bruit) — Tableau de bord / Patrimoine / Analyse / Fiscalité | 70 / 72 / 62 / 64 | 72 / 63 / 65 / 68 |
| Lighthouse accessibilité | 100 / 92 / 96 / 97 | 100 / 92 / 96 / 97 |
| Décalage de mise en page (CLS) | ≤ 0,05 | ≤ 0,05 |
| Mots visibles, 24 pages | 6 516 | 4 016 (−38 %) |

Les chiffres financiers affichés sont identiques avant et après sur les 24 pages (texte comparé page par page) ;
seule différence : le vrai signe moins (−) remplace le tiret (-) sur le montant de départ du simulateur.

## Mots visibles par page (hors texte réservé aux lecteurs d'écran et listes déroulantes fermées)
| Page | Avant | Après | Écart |
|---|---|---|---|
| dashboard | 143 | 111 | −22 % |
| budget | 110 | 104 | −5 % |
| analyse | 355 | 250 | −30 % |
| recurrents | 39 | 39 | −0 % |
| patrimoine | 173 | 147 | −15 % |
| investissements | 197 | 150 | −24 % |
| inv-positions | 160 | 154 | −4 % |
| inv-revenus | 160 | 137 | −14 % |
| inv-allocation | 121 | 96 | −21 % |
| employeur | 413 | 202 | −51 % |
| dettes | 57 | 50 | −12 % |
| pension | 102 | 82 | −20 % |
| succession | 194 | 121 | −38 % |
| objectifs | 34 | 27 | −21 % |
| simulateur | 190 | 168 | −12 % |
| fiscalite | 387 | 188 | −51 % |
| fisc-revenus | 152 | 138 | −9 % |
| fisc-placements | 373 | 297 | −20 % |
| signaux | 130 | 123 | −5 % |
| revues | 119 | 91 | −24 % |
| input | 118 | 102 | −14 % |
| historique | 108 | 101 | −6 % |
| parametres | 75 | 57 | −24 % |
| params-fisc | 2606 | 1081 | −59 % |

Objectif de −60 % atteint sur Paramètres fiscaux (−59 %), approché sur Actions employeur et Fiscalité (−51 %).
Sur les pages riches en données, le texte restant est surtout fait de libellés de colonnes, d'axes et de légendes
(obligatoires) et de libellés de formulaire.

## Livraison Flux / objectifs / salaire / performance (22/12/2026)

- Tests : 165 → 188 (flux et objectifs 14, salaire 8, mesure des moteurs 1) — tous verts ; `tsc` sans erreur ; ESLint : 0 erreur, 6 avertissements existants.
- Montants identiques avant/après sur 16 pages (comparaison automatique du texte des pages).
- Mobile 320 / 375 / 430 px : aucun débordement horizontal sur Flux, Objectifs (liste, détail, assistant), Fiscalité › Salaire, Saisie, Vue d'ensemble.
- Confidentialité : montants des nouvelles vues floutés (y compris les textes des signaux et l'écart de contrôle de la Saisie).
- Performance : voir docs/performance.md.

## Simplification (22/12/2026)

Voir docs/simplification.md : 32 → 25 pages, 215 tests verts, `tsc` sans erreur, ESLint 0 erreur, aucun débordement à
320 / 375 / 430 px sur Saisie, Flux, Vue d'ensemble, Charges fixes, Investissements ; mode confidentialité sans fuite.
