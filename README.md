# Budget & Patrimoine

Application de suivi financier personnel : saisie mensuelle, dashboard, et suivi des investissements.

Stack : **Next.js 14 (App Router)** · **Vercel Postgres (Neon)** · **Prisma** · **NextAuth (credentials)** · **Recharts** · **Finnhub** (cours boursiers) · **xlsx** (import Excel)

## 1. Installation locale

```bash
npm install
cp .env.example .env
```

Remplis `.env` :
- `DATABASE_URL` / `DIRECT_URL` : depuis Vercel Postgres (Storage → créer une base Postgres → onglet `.env.local`)
- `NEXTAUTH_SECRET` : `openssl rand -base64 32`
- `NEXTAUTH_URL` : `http://localhost:3000` en local
- `FINNHUB_API_KEY` : clé gratuite sur https://finnhub.io (60 requêtes/minute gratuites)

```bash
npx prisma db push   # crée les tables
npm run dev           # http://localhost:3000
```

## 2. Déploiement sur Vercel

1. Pousse ce projet sur un repo GitHub.
2. Sur [vercel.com](https://vercel.com) → **New Project** → importe le repo.
3. Onglet **Storage** → **Create Database** → Postgres (Neon) → connecte-la au projet (les variables `DATABASE_URL`/`DIRECT_URL` sont injectées automatiquement).
4. Ajoute dans **Settings → Environment Variables** :
   - `NEXTAUTH_SECRET`
   - `NEXTAUTH_URL` = url de production (ex: `https://ton-projet.vercel.app`)
   - `FINNHUB_API_KEY`
5. Déploie. Chaque push sur `main` redéploie automatiquement (déploiement continu déjà natif à Vercel + GitHub).
6. Après le premier déploiement, exécute une fois `npx prisma db push` (en local, pointé sur la base de prod) pour créer les tables — ou ajoute-le au script `build` (déjà fait avec `postinstall`/`build` qui lance `prisma generate`; pense à lancer `db push` manuellement au moins une fois).

## 3. Structure du projet

```
app/
  login/, register/        pages d'authentification
  input/                   saisie mensuelle (formulaire, historique, import Excel)
  dashboard/                vue mensuelle, évolution, annuelle, YoY, widget investissements
  investments/              positions, cours live, historique, allocation
  api/
    auth/[...nextauth]/     NextAuth
    register/               création de compte
    entries/                CRUD des lignes budgétaires mensuelles
    investments/             transactions boursières
    prices/refresh/          mise à jour des cours (voir docs/sources-de-prix.md)
    import-excel/            parsing + mapping automatique d'un .xlsx
lib/
  categories.ts             source unique de vérité des catégories/groupes
  aggregate.ts               calculs (totaux mensuels, YoY, cumul YTD, moyenne mobile...)
  auth.ts, prisma.ts
components/
  InputClient.tsx, HistoryTable.tsx, ExcelImport.tsx
  DashboardClient.tsx, StatTile.tsx
  InvestmentsClient.tsx
  BlurToggle.tsx             toggle "flouter les chiffres" (CSS blur), contexte React
prisma/schema.prisma
```

## 4. Notes d'implémentation

- **Compte à deux** : règles, données et limites dans `docs/compte-a-deux.md`.
- **Catégories** : centralisées dans `lib/categories.ts`. Pour ajouter/renommer un poste, modifie uniquement ce fichier — formulaire, dashboard et import Excel suivent automatiquement.
- **Lien Saisie → Investissements** : quand tu remplis la catégorie "Investissement" en vue détaillée, un encart apparaît pour préciser ticker/quantité/prix. À l'enregistrement, une `Transaction` est créée et liée à la ligne (`MonthEntry.transactionId`), donc traçable jusqu'à `/investments`.
- **Fusion visuelle du tableau historique** : `HistoryTable.tsx` calcule des "runs" de valeurs consécutives identiques par catégorie et les affiche avec `colSpan`.
- **Flouter les chiffres** : `BlurProvider` pose une classe CSS sur un conteneur ; tout montant doit être rendu via le composant `<Money value={...} />` pour hériter du flou.
- **Import Excel** : `/api/import-excel` ne fait *que* l'aperçu (aucune écriture) ; la confirmation appelle ensuite `/api/entries` pour chaque mois détecté.
- **Cours boursiers** : mis à jour par `/api/prices/refresh` (sources et limites : docs/sources-de-prix.md).

## 5. Pistes d'extension

- Heatmap dépenses × catégorie × année (actuellement : bar chart annuel groupé — une vraie heatmap peut être ajoutée avec une grille colorée custom).
- Édition/suppression fine d'une transaction d'investissement depuis l'UI (l'API le permet déjà via Prisma, il manque juste les boutons).
- Regroupement des sous-catégories dans le formulaire détaillé (le modèle Prisma les supporte déjà via `subCategory`).
- Tests (Vitest/Playwright) et validation serveur plus poussée avec `zod` sur toutes les routes.

## Base de données : migrations

Le build Vercel lance `node scripts/db-deploy.mjs` (et non plus `prisma db push --accept-data-loss`) :

- les changements de schéma passent par des fichiers SQL dans `prisma/migrations/<date>_<nom>/migration.sql` ;
- au premier déploiement, la base existante est automatiquement « baselinée » (aucune donnée effacée ; si un alignement devait supprimer des données, le build s'arrête) ;
- une migration destructive doit donc être écrite explicitement — rien n'est plus jamais supprimé en silence.

## Tests

`npm test` exécute les tests des calculs (budget, récurrents, épargne, ratios, prêts, taux de change, export CSV).

## Définitions financières (source unique : `lib/metrics.ts`, `lib/aggregate.ts`)

- **Épargne d'un mois** = (solde fin − solde début) + montant net investi (achats − ventes).
  Le solde de début manquant est repris du solde de fin du mois précédent. **Sans soldes,
  l'épargne est inconnue** : le mois est exclu des moyennes et des taux, et signalé.
  (Les anciennes catégories « épargne » ne sont plus utilisées pour ce calcul.)
- **Capital investi** = coût d'acquisition des titres encore détenus.
- **Valeur de marché** = quantité × dernier cours ; un titre sans cours est valorisé au prix
  d'achat et signalé.
- **Patrimoine net** = liquidités + investissements (base choisie : prix d'achat par défaut,
  ou valeur de marché) + non coté − dettes restantes.
- **Taux de change** : jamais de valeur par défaut silencieuse (voir `lib/rates.ts`).

## Retour arrière des migrations

Chaque migration additive indique sa commande d'annulation en commentaire. En cas de problème
après un déploiement : revenir au déploiement précédent sur Vercel (« Instant Rollback ») —
les colonnes et tables ajoutées sont ignorées par l'ancienne version, aucune donnée n'est perdue.

## Variables d'environnement

`ALLOW_DEMO_LOGIN=true` active le compte de démonstration (désactivé par défaut).

`FIELD_ENCRYPTION_KEY` (obligatoire pour le module Succession) : clé AES-256 de 32 octets en base64, générée avec `openssl rand -base64 32`. Elle chiffre contacts, emplacements de documents, notes et bénéficiaires. **Conservez-la en lieu sûr : si elle est perdue ou changée, ces champs deviennent illisibles.** Sans elle, la saisie Succession est bloquée (aucun stockage en clair).

## Investissements (phases A et B)

- Modèle **Instrument** (ISIN, type, devise, source et fréquence de prix, TER, classe d'actifs,
  région, secteur, épargne-pension) ; les transactions existantes sont reprises automatiquement.
- **Historique des prix** complet → valeur de marché reconstruite à n'importe quelle date.
- Sources de prix : voir `docs/sources-de-prix.md` (licences et limites).
- Performance : XIRR (investisseur), TWR (placements), résultats réalisé / latent — `lib/performance.ts`,
  `lib/portfolioPerformance.ts`. Annualisation uniquement au-delà d'un an.
- Coûts : courtage, TOB et autres taxes par transaction ; frais courants (TER) et projection de leur effet.
- Paramètres fiscaux versionnés (`prisma/data/02_tax_parameters.sql`), visibles dans
  Paramètres → Paramètres fiscaux avec leur source, leur date et leur statut.

## Fiscalité belge (phase C) — Projeter → Fiscalité

Aperçu par année de revenus, exportable en CSV : épargne-pension, intérêts d'épargne réglementée
(par titulaire), dividendes (exonération pour les actions uniquement), TOB payée vs attendue,
taxe Reynders retenue, estimation des plus-values (depuis 2026). Moteur : `lib/tax/investments.ts` (placements) et `lib/tax/engine.ts` (impôt).
Hypothèses non vérifiées affichées en clair (méthode d'identification des parts vendues).
Non couvert : épargne à long terme (dépend des revenus et de règles régionales), calcul de la
taxe Reynders (exige le TIS publié par chaque fonds — seul le montant retenu est repris).

## Planification probabiliste (phase D) — Projeter → Simulateur → Monte Carlo

`lib/montecarlo.ts` (moteur pur, graine fixe), exécuté dans un Web Worker (`lib/mc.worker.ts`).
Rendements log-normaux corrélés par classe d'actifs, rééquilibrage mensuel, frais, inflation,
événements ponctuels, taxe anticipative d'épargne-pension (paramètres du module fiscal).
Résultats P10/P50/P90 nominaux et réels, probabilité par objectif, scénarios enregistrés et comparés.
Hypothèses par défaut illustratives et modifiables ; volatilité nulle = calcul déterministe (testé).

## Signaux et revue mensuelle (phase E)
- `lib/insightsEngine.ts` : règles déterministes (dépassement de budget, taux d'épargne bas, cours périmés, saisie incomplète, dérive d'allocation, échéance fiscale, objectif compromis). Seuils réglables dans Paramètres → Signaux ; chaque signal peut être ignoré ou reporté de 7 jours.
- `lib/monthlyReview.ts` : revue du dernier mois clos et complet, archivée automatiquement (Vue d'ensemble → Revues mensuelles). Chaque chiffre affiche sa méthode de calcul. Une revue archivée n'est remplacée que sur demande (« Recalculer »), avec numéro de version.
- Notifications : uniquement dans l'application. Aucune notification externe, donc aucun montant envoyé à l'extérieur.

## Succession (phase F) — Patrimoine → Succession
- Inventaire d'organisation (comptes, contrats, immobilier, dettes, instructions), régime de propriété, bénéficiaires par rang, contacts et emplacement des documents. Champs sensibles chiffrés (AES-256-GCM, `lib/server/crypto.ts`).
- Refus à la saisie de tout ce qui ressemble à un mot de passe, code PIN ou numéro de compte.
- Valeurs liées aux positions, au non coté et aux dettes de l'application ; usufruit et nue-propriété non chiffrés (dépendent de l'âge et de barèmes régionaux). Aucun calcul de droits de succession.
- Dossier familial imprimable (`/patrimoine/succession/dossier`, montants exclus par défaut).
- Foyer : visible des autres membres uniquement si le module « Succession » est partagé dans Paramètres → Foyer (désactivé par défaut).
- Accès d'urgence : conception seulement (`docs/acces-urgence-conception.md`), non implémenté.

## Actions de l'employeur (lots)
- Chaque entrée de titres est un **lot** avec son origine : achat, achat via le plan, matching, gratuites, RSU/PSU, dividende réinvesti (`lib/lots.ts`, source unique). Les transactions existantes sont des « achats », inchangées.
- **Capital propre** = ce que vous avez payé (achats + plan + frais). **Apport de l'employeur** = valeur à la réception des actions offertes + décote du plan. Le **prix d'acquisition** (base « prix d'acquisition » du patrimoine net) = capital propre + apport + dividendes réinvestis.
- Lots non acquis (RSU dont la date de vesting est future) : exclus du patrimoine par défaut (option dans l'onglet « Actions de l'employeur ») ; lots bloqués : inclus, avec leur date de fin de blocage.
- Épargne : les actions reçues ne sont jamais comptées ; elles apparaissent à part (« Actions reçues de l'employeur »).
- Performance : XIRR sur votre argent (les actions offertes sont un gain) ; TWR à partir de la valeur à la réception. Résultat réalisé **lot par lot** (FIFO par défaut, LIFO réglable par instrument).
  ⚠ Changement de définition : le capital investi et le résultat réalisé suivent désormais les lots (FIFO) et incluent les frais d'achat, au lieu du prix moyen pondéré hors frais.
- Fiscalité : avantage imposable reconnu (fiche de paie) prioritaire ; sinon estimation avec la décote d'indisponibilité paramétrée (`employer.lockup_discount_pct`, `employer.lockup_min_years`, statut « à vérifier », source : guide Legal 500). Base des plus-values pour ces lots : paramètre `employer.cgt_basis_benefit_value`, non renseigné → ventes signalées sans estimation.
- Migration `20261220190000_employer_equity` : additive, testée sur une copie, plan de retour arrière dans le fichier.
