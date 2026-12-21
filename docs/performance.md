# Performance — rapport (D1 mesure, D2 causes, D3 corrections)

Mesures de laboratoire du 22/12/2026 sur la version de production locale (`next build && next start`), mêmes données de
démonstration avant et après, Chromium sans cache, **processeur ralenti ×4** (téléphone moyen), fenêtre 1280×900.
Script : `perf.js` (non livré : outil de mesure local) — PerformanceObserver (`largest-contentful-paint`, `layout-shift`, `longtask`)
+ comptage des requêtes `/api/*`. INP n'est pas mesurable sans utilisateur réel : il est approché par la durée des tâches
longues déclenchées par une interaction (colonne « Interactions »).

Limites honnêtes : une mesure de laboratoire varie de ±15 % d'une exécution à l'autre ; le bac à sable bloque les API
externes (cours, taux BCE), donc le bandeau « Taux USD indisponible » apparaît en cours de chargement et crée un décalage
(CLS) qui n'existe pas en production quand le taux est disponible (Fiscalité : 0,04 à 0,65 selon l'instant où il arrive).

## 1. Chargement direct (LCP ms · CLS · TBT ms · plus longue tâche ms · requêtes API · doublons)

| Page | LCP | CLS | TBT | Tâche max | Requêtes | Doublons |
|---|---|---|---|---|---|---|
| Vue d'ensemble | 1648 → 648 | 0.036 → 0.044 | 418 → 113 | 257 → 139 | 19 → 18 | /api/preferences×2, /api/goals×2 → — |
| Budget | 552 → 440 | 0.012 → 0.021 | 0 → 0 | 0 → 0 | 16 → 17 | /api/preferences×2 → — |
| Analyse | 812 → 548 | 0.021 → 0.021 | 227 → 88 | 166 → 93 | 16 → 14 | /api/preferences×3 → — |
| Récurrents | 604 → 624 | 0.012 → 0.012 | 36 → 0 | 86 → 0 | 15 → 14 | /api/preferences×2 → — |
| Patrimoine | 592 → 520 | 0.021 → 0.012 | 114 → 76 | 164 → 102 | 16 → 15 | /api/household/shared-data×2 → — |
| Investissements | 868 → 408 | 0.012 → 0.118 | 105 → 130 | 155 → 158 | 15 → 14 | /api/preferences×2 → — |
| Dettes | 444 → 276 | 0 → 0 | 4 → 0 | 54 → 0 | 3 → 3 | — → — |
| Objectifs | 456 → 380 | 0.013 → 0.011 | 0 → 33 | 0 → 83 | 16 → 16 | /api/goals×2 → — |
| Simulateur | 1072 → 960 | 0.015 → 0.021 | 103 → 71 | 141 → 121 | 18 → 17 | /api/preferences×3 → /api/preferences×2 |
| Fiscalité | 772 → 512 | 0.616 → 0.039 | 236 → 92 | 193 → 119 | 18 → 20 | — → — |
| Saisie | 180 → 192 | 0.154 → 0.021 | 0 → 4 | 0 → 54 | 12 → 15 | — → — |

## 2. Navigation entre onglets (temps jusqu'à stabilité, ms · requêtes)

| Navigation | Temps | Requêtes |
|---|---|---|
| Vue d'ensemble → Patrimoine | 277 → 87 | 5 → 4 |
| Patrimoine → Investissements | 753 → 0 | 4 → 3 |
| Investissements → Budget | 0 → 0 | 5 → 6 |
| Budget → Analyse | 501 → 139 | 5 → 3 |
| Analyse → Objectifs | 0 → 0 | 5 → 5 |
| Objectifs → Simulateur | 501 → 0 | 7 → 3 |
| Simulateur → Vue d'ensemble | 432 → 0 | 8 → 7 |

« 0 » = aucune tâche longue après le clic : la page est utilisable immédiatement. L'étape « Objectifs → Fiscalité » est
devenue « Objectifs → Simulateur » (la section Projeter s'ouvre désormais sur le simulateur).

## 3. Interactions (somme des tâches longues après l'action, ms)

| Interaction | Avant → après |
|---|---|
| Masquer les montants (Vue d'ensemble) | 0 → 0 |
| Valeur de marché (Vue d'ensemble) | 127 → 153 |
| Changer de période (Analyse) | 131 → 168 |
| Saisie d'un montant (profil fiscal, 6 frappes) | 593 → 0 |

## 4. Moteurs (durée moyenne, Node, `tests/bench/engines.bench.test.ts`)

| Moteur | Durée | Conclusion |
|---|---|---|
| Fiche fiscale complète (`computeTax`, avec taux marginal) | 0,20 ms | négligeable |
| Fiche fiscale sans taux marginal | 0,04 ms | négligeable |
| Opportunités fiscales (`findOpportunities`, ~10 recalculs) | 0,58 ms | négligeable |
| Monte Carlo (2 000 scénarios) | déjà dans un Web Worker (`mc.worker.ts`) | inchangé |

**Décision mesurée** : le moteur fiscal, les opportunités et les signaux ne justifient PAS un Web Worker (moins d'1 ms ;
le coût de transfert vers un worker serait supérieur). Le temps passé venait du **rendu** (graphiques Recharts) et du
**recalcul à chaque frappe**, pas du calcul.

## 5. Profil CPU (Vue d'ensemble, ×4)

Premiers postes : bibliothèque de graphiques Recharts (~200 ms cumulés), `fetch` (19 requêtes), ramasse-miettes,
React. → La tâche longue de 257 ms était le dessin simultané de tous les graphiques à l'hydratation.

## 6. Taille du code (First Load JS)

| Route | Avant | Après |
|---|---|---|
| /dashboard | 263 kB | 270 kB (+ moteur d'objectifs, carte « Disponible ce mois ») |
| /budget (Flux) | 253 kB | 258 kB |
| /input | 134 kB | 139 kB (+ brut / précompte ; zod et le moteur fiscal tenus hors de la page) |
| /projeter/fiscalite | 292 kB | 296 kB (+ vue Salaire, chargée à la demande) |
| /objectifs · /objectifs/[id] · /objectifs/nouveau | — | 141 · 263 · 140 kB |
| Partagé | 87,8 kB | 87,8 kB |

## 7. Causes vérifiées (D2)

| Cause supposée | Constat | Correction |
|---|---|---|
| Tout recalculer de façon synchrone à chaque saisie | **Oui** (fiche fiscale : recalcul + journal enregistré à chaque frappe) | recalcul 400 ms après la dernière frappe ; « Calcul… » sur l'indicateur concerné ; enregistrement automatique séparé |
| Calculs dans le rendu sans mémoïsation | Non (déjà `useMemo`) | — |
| État global qui re-rend toute l'app (confidentialité, période) | Partiel : enveloppe `div` re-stylée en plus de `<html>` | une seule classe sur `<html>`, valeur de contexte mémoïsée |
| Requêtes en double / en cascade | **Oui** : préférences ×2–3, objectifs ×2, données du foyer ×2 | lectures identiques simultanées partagées ; préférences dans un magasin unique |
| Cours / VNI rechargés à chaque page | Partiel (cache 60 s côté client, 15 min côté serveur) | cache client indexé sur la version des données : réutilisé entre pages tant que rien n'est enregistré |
| Monte Carlo / fiscalité sur le fil principal | Monte Carlo : déjà en worker ; fiscalité : < 1 ms | aucune (mesuré) |
| Longues listes non virtualisées | Oui (transactions, tableaux) | rendu progressif par paquets (60–80 lignes) + bouton « Afficher les N lignes suivantes » |
| Animation lourde | Écouteur `scroll` (en-tête condensé) ; transition de page pouvant bloquer 600 ms | IntersectionObserver ; transition plafonnée à 250 ms ; `backdrop-filter` limité à l'en-tête et à la barre du bas (petites surfaces) |
| Gros bundle | Recharts dans toutes les pages à graphiques | graphiques différés (`LazyChart`) : hauteur réservée, dessin quand ils approchent de l'écran, pendant un temps libre |
| Décalages de mise en page | Saisie : « Aucune catégorie » affiché avant la réponse (CLS 0,154) | squelette de hauteur fixe jusqu'à la réponse (0,021) ; et plus d'état vide trompeur |

## 8. Ce qui a été fait (D3)

- **Couche de données unique** (`lib/api.ts`) : GET identiques simultanés partagés ; **version des données** incrémentée
  à chaque écriture (y compris par un `fetch` direct) → les caches de données (`useWealthSnapshot`, `useInvestmentData`)
  et donc les résultats dérivés sont relus seulement quand quelque chose a changé. Lectures en parallèle (`Promise.all`).
- **Recalcul différé** (`useDebounced`, 400 ms) pour la fiche fiscale ; indicateur « Calcul… » local.
- **Graphiques différés** (`components/charts/LazyChart.tsx`) pour les 20 graphiques de l’application.
- **Listes progressives** (`lib/hooks/useProgressive.tsx`) : `DataTable` (bureau et mobile) et transactions.
- **Mouvement léger** : en-tête condensé par IntersectionObserver, transition de page ≤ 250 ms.
- **Aucun chiffre modifié** : les montants de 16 pages comparés avant/après sont identiques (Analyse, Récurrents,
  Patrimoine, Investissements ×4, Dettes, Épargne-pension, Actions employeur, Succession, Simulateur, Fiscalité ×3, Historique).

## 9. Restant

- Bandeau des taux : apparaît après le chargement quand l'API BCE ne répond pas (décalage de mise en page). À traiter en
  réservant sa place ou en le déplaçant hors du flux si cela se produit en production.
- Simulateur : une 2e lecture des préférences (écriture puis relecture, séquentielle).
