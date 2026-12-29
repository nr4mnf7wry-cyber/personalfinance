# Architecture

Next.js 14 (App Router) · TypeScript strict · Prisma/Postgres · Tailwind · Recharts. Une seule langue active (français).

## Couches
| Couche | Dossier | Règle |
|---|---|---|
| Domaine (calculs purs) | `lib/finance/` (épargne, patrimoine, valorisation, rendements, lots, prêts, projections), `lib/tax/` (paramètres, moteur IPP, placements, opportunités, scénarios), `lib/budget/`, `lib/fx/` | Aucune UI, aucun `fetch`. Source unique de chaque calcul. Testé dans `tests/`. |
| Données client | `lib/api.ts` (`getJson`, `sendJson`, `errorOf`) et hooks `lib/hooks/` (`useWealthSnapshot`, `usePreferences`…) | Les composants n'appellent jamais `fetch` directement. |
| Serveur | `app/api/**/route.ts`, `lib/server/` | Authentification par `requireUser()` uniquement ; champs sensibles chiffrés (`lib/server/crypto.ts`). |
| Kit d'interface | `components/ui/` (PageHeader, Kpi, Amount, Masked, DataTable, Drawer, Dialog, Segmented, InfoTip, Field, StatusBadge…), `components/charts/kit.tsx` | Tout montant passe par `Amount` (formatage + masquage). Texte libre contenant des montants : `Masked`. |
| Fonctionnalités | `components/{dashboard,budget,wealth,investments,planning,tax,settings}` | Une fonctionnalité ne contient que ses écrans ; elle utilise les couches ci-dessus. |
| Gabarit | `components/layout/` (AppShell, Nav, recherche, confidentialité), `components/help/` | Mouvement commun, aide, recherche. |

## Conventions
- **Formatage** : uniquement `lib/format.ts` (fr-BE, vrai signe moins). Aucun `Intl.NumberFormat` ni `toLocaleString` ailleurs.
- **Textes** : `lib/i18n/fr/<fonctionnalité>.ts`, lus par `msg("clé")` importé de `lib/i18n/<fonctionnalité>`. Une page ne charge que les dictionnaires de ses fonctionnalités. Nouvelle langue : copier `lib/i18n/fr/`.
- **Explications** : jamais en phrase sur l'écran. Une définition = une entrée de `lib/help/concepts.ts`, réutilisée par `InfoTip concept="…"`, le panneau « ? », la page `/aide` et la recherche. Une note propre à la page s'écrit `<Note>` : elle n'apparaît que dans le panneau d'aide.
- **Paramètres fiscaux** : jamais dans le code ; `prisma/data/*.sql` (année, région, source, statut).
- **Données manquantes** : `null` = « non renseigné », jamais 0.
- **Styles** : jetons de `lib/tokens.ts` (couleurs, typographie, mouvement `--motion-*`, élévation `--elev-1/2`). Pas de couleur hexadécimale dans les composants.
- **Mouvement** : CSS natif (`app/globals.css`), `transform`/`opacity` uniquement. Apparitions : `useReveal` / `useRevealAll` (`lib/hooks/useReveal.ts`), seule implémentation. « Réduire les animations » (système ou réglage) coupe tout.
- **Migrations** : additives, avec le SQL de retour arrière en commentaire.
- **Taille** : viser < 250 lignes par composant et < 50 lignes par fonction ; découper par sous-composant plutôt que par abstraction prématurée (règle des 3 occurrences).

## Contrôles (CI GitHub)
`npm run typecheck` · `npm run lint` (ordre des imports, doublons d'imports) · `npm test` (domaine, profils fiscaux, recherche, filet de sécurité). Toute modification d'un calcul doit garder les tests verts ; un écart de chiffre doit être expliqué.

## Ajouts (Flux, objectifs, salaire, performance)

- `lib/flux/flow.ts` — flux du mois, capacité, limites indicatives, projets suggérés.
- `lib/goals/plan.ts` (fonctions communes, suivi de projet), `lib/goals/verdict.ts` (vue et verdict d'un objectif d'après le plan), `lib/goals/current.ts` (cible / montant actuel par source), `lib/goals/schema.ts` (API). Financement des objectifs : plan pluriannuel (`lib/fplan/goalOutcomes`, `lib/hooks/usePlanGoals`) ; ancien calcul archivé dans `lib/goals/legacy/` (comparaison unique des dates seulement).
- `lib/tax/salary.ts` (estimation, rapprochement, cumul, report dans la fiche) ; `salarySchema.ts` (API) ; `scale.ts` (barème partagé).
- `lib/hooks/useGoalsData.ts` (une source pour Flux, Objectifs, Vue d'ensemble, signaux, revues), `useSalaryLedger.ts`, `useDebounced.ts`, `useProgressive.tsx`.
- `components/flux`, `components/goals`, `components/tax/TaxSalary.tsx`, `components/tax/SalaryInline.tsx`, `components/charts/LazyChart.tsx`.
- API : `/api/goals` (+ `[id]`, `[id]/contributions`), `/api/flow`, `/api/salary`.
- Couche de données : `getJson` partage les lectures simultanées ; `getDataVersion()` invalide les caches à chaque écriture.
- Détails : docs/flux-objectifs.md, docs/performance.md.

## Simplification (calendrier, épargne automatique)

- `lib/calendar/` : `month.ts` (calcul unique Saisie/Flux, piliers Kakeibo, saisie « 12,5+8 »), `fixedCosts.ts` (occurrences), `consistency.ts` (invariant total = sans date + datées), `schema.ts`.
- `lib/savings/` : `savings.ts` (stock, flux, effet marché, rapprochement), `balances.ts` (soldes pré-remplis, soldes manquants).
- `lib/hooks/useCalendarMonth.ts` (cache par mois, préchargement, ajouts optimistes), `useCalendarContext.ts`, `useAlerts.ts` (≤ 2 alertes).
- `components/calendar/` : `EntrySheet`, `SaisieClient`, `FixedCostsManager` (le calendrier partagé est désormais le planificateur, ci-dessous).
- API : `/api/days` (+ `[id]`), `/api/fixed-costs` (+ `[id]`), `/api/balances` (soldes par compte), `/api/flow` (début et fin de mois).
- Détails et chiffres : docs/simplification.md.

## Plan, planificateur et performance de navigation (décembre 2026)
- Navigation : Vue d'ensemble · Plan (Ce mois, Objectifs, Projection) · Patrimoine (Synthèse, Investissements, Dettes, Fiscalité) · + Saisie.
- `app/(app)/layout.tsx` : cadre persistant (en-tête, navigation, fournisseurs) — les pages ne se remontent plus. `app/(app)/loading.tsx` : squelette.
- `components/layout/AppShell.tsx` : transition de page sans attente (onglet actif immédiat, squelette après 40 ms, jamais d'attente sur les données), préchargement code + données au survol/focus/toucher (`lib/routeData.ts`).
- `lib/api.ts` : cache stale-while-revalidate des GET, clé = version des données (toute écriture invalide).
- Moteur fiscal dans un Web Worker (`lib/tax/tax.worker.ts`, `lib/tax/useTaxCompute.ts`), mémorisé par empreinte des entrées.
- Planificateur : `components/planner/` (Planner, SummaryBar, parts, dnd), `lib/planner/model.ts` (postes, vue Liste = synthèse), `lib/hooks/usePlanner.ts` (actions optimistes, annulation), API `/api/planned`. Un seul composant pour Saisie et Plan › Ce mois.
- Hypothèses uniques : `lib/plan/assumptions.ts`, `lib/hooks/useAssumptions.ts` (préférences), `components/plan/AssumptionsPanel.tsx`.
- Sources des objectifs : `lib/goals/sources.ts` (cascade par priorité ou parts fixes + versements payés après la date de valeur) .
- Fiscalité : une page (`components/tax/TaxSheet.tsx`) ; profil dans Paramètres › Profil fiscal (`components/tax/TaxProfilePage.tsx`).
- Budgets de performance en CI : `tests/perf/navigation-budgets.mjs` (job « perf », client de base factice `tests/perf/prisma-stub.js`, données fictives).
- Migrations additives : `20261224090000_planner`, `20261224100000_plan_goals` (chacune avec rollback.sql). Table `TaxScenario` conservée (archive), interface retirée.
- Plan pluriannuel — intégration : `lib/plan/planVersions.ts` (version enregistrée → cibles mensuelles et annuelles, plan vs réel, re-forecast, comparaison des versions), `lib/plan/planProjection.ts` (projection « Selon le plan »), `lib/plan/planYear.ts` (année du plan lue, invitation « Préparer le plan N+1 »), hooks `useActivePlan` (Ce mois, Saisie, Vue d'ensemble), `usePlanGoals` (Objectifs, Projection), `usePlanVersions` (re-forecast).
