# Simplification — rapport avant / après (22/12/2026)

## Ce qui a été retiré (données conservées en base, récupérables)

| Page | Ce qui reste |
|---|---|
| Signaux (+ réglages des signaux) | Le moteur tourne en arrière-plan : au plus 2 alertes sur la Vue d'ensemble, et les alertes en ligne là où elles s'appliquent (soldes manquants dans la Saisie, cours périmé dans Investissements). Table `InsightState` intacte. |
| Revue mensuelle | Rien de visible. Bilan de fin de mois facultatif dans Flux (3 questions, désactivé par défaut). Table `MonthlyReview` intacte. |
| Récurrents | Le moteur de détection propose les **charges fixes** (Paramètres › Charges fixes) qui alimentent le calendrier. |
| Succession | Propriétaire / indivision restent sur les comptes et biens. Bénéficiaires, dossier familial, accès d'urgence : UI, routes et code retirés ; tables `EstateAsset` et `Beneficiary` intactes. Module de partage « estate » retiré. |
| Actions employeur (page) | Dans Investissements › Positions (filtre Origine, lots, badges) et un bloc compact dans la Synthèse. Plans d'entreprise : Investissements › Transactions. |
| Épargne-pension (page) | Investissements › Épargne-pension. |

Anciennes adresses : redirigées (next.config.js) vers l'endroit où l'information vit désormais. Test automatique :
plus aucun lien interne vers une page retirée (`tests/calendar.test.ts`).

## Chiffres

| | Avant | Après |
|---|---|---|
| Pages (`page.tsx`) | 32 | 25 (dont 1 nouvelle : Charges fixes) |
| Lignes de code (app, components, lib) | 21 374 | 20 996 |
| Code retiré (fichiers supprimés + Vue d'ensemble réécrite) | — | ≈ 1 700 lignes |
| Code ajouté (calendrier, épargne, charges fixes, API) | — | ≈ 1 700 lignes |
| JS des pages retirées (propre à la page) | 40 kB au total (8 pages) | 0 |
| Vue d'ensemble (First Load JS) | 270 kB | 160 kB (plus de graphiques Recharts) |
| Saisie | 139 kB | 152 kB (calendrier ; la vue « Totaux du mois » est chargée à la demande) |
| Flux | 258 kB | 264 kB |
| Partagé | 87,8 kB | 87,8 kB |
| Tests | 188 | 215 |

## INP du calendrier (mesure de laboratoire, Chromium)

| Interaction | Sans ralentissement | Processeur ×4 (téléphone moyen) |
|---|---|---|
| Ajouter une dépense (clic « Ajouter ») | 16–32 ms | 64–128 ms |
| Ouvrir la feuille de saisie | 8–24 ms | 32–96 ms |
| Changer de mois (préchargé) | 35–45 ms | 144–176 ms |

Ajout optimiste (l'écran change avant la réponse du serveur), totaux recalculés pour le seul mois, grille mémorisée,
mois voisins préchargés. Objectif « < 100 ms » tenu sans ralentissement ; sur téléphone moyen simulé, l'ajout reste
sous 130 ms et le changement de mois autour de 160 ms.

## Définitions (source unique)

- **Plus-value actions employeur** = valeur actuelle de tous les lots détenus − argent réellement payé ; % sur cet argent
  (`lib/finance/employerEquity.ts › ownMoneyReturn`). Lots reçus : gain en €, « Reçu gratuitement ». XIRR sur l'argent propre.
- **Épargne** (`lib/savings/savings.ts`) : stock = liquidités + investissements + épargne-pension ; flux = Δ liquidités +
  argent investi net ; effet marché calculé position par position ; contrôle Δ stock = épargne + marché + actions reçues.
  Mois sans soldes : « Historique (méthode ancienne) ». Seule saisie restante : le solde de fin de mois, pré-rempli.
- **Calendrier** (`lib/calendar/month.ts`) : un seul calcul pour Saisie et Flux. Reste à dépenser = revenus − charges fixes
  (payées + prévues) − objectif d'épargne − dépenses variables. Lignes datées = sous-lignes d'une catégorie :
  total du mois = part sans date + somme des datées (invariant maintenu côté serveur, `lib/server/days.ts`).
- **Charges fixes** (`lib/calendar/fixedCosts.ts`) : mensuelle, trimestrielle, annuelle ; date de fin ; exception pour un
  mois ; « pour tous les mois suivants » crée une nouvelle version (l'historique payé ne bouge pas).

## Migration `20261223090000_simplify_calendar_savings` (additive)

Nouvelles tables `DayEntry`, `FixedCost` ; colonnes `MonthEntry.undated`, `MonthBalance.accountBalances/confirmedAt`,
`MonthFlow.expectedIncome/savingsGoal/startConfirmedAt/reflection`, `Category.pillar/archived`.
Catégories « Épargne » archivées (historique intact). Totaux mensuels existants : inchangés, affichés « Mois (sans date) ».
Charges récurrentes détectées : proposées à confirmer (le jour de prélèvement est demandé, jamais deviné).
Annulation : `rollback.sql`.
