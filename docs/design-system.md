# Système de design — Budget & Patrimoine

Principes : calme plutôt que chargé · une question et un indicateur principal par page · les chiffres sont l'interface · expliquer plutôt que décorer · chaque chiffre montre sa base, sa date et son statut · détails à la demande.

## Jetons (`lib/tokens.ts` — source unique)
- **Couleurs** : `ink` (marine, texte et structure), `accent` (or décoratif), `accent-strong` (or pour texte/boutons), neutres `gray-50…900`, `canvas`, `surface`, `line`.
- **Sémantique** (signaux financiers et statuts uniquement) : `positive`, `negative`, `warning`, `info`, chacune avec `-soft`.
- **Graphiques** : `viz[0..7]`, 8 teintes sourdes, distinctes pour les daltonismes (ΔE ≥ 14 en simulation protan/deutan/tritan), ≥ 3:1 sur blanc. Jamais de vert/rouge pour une série neutre.
- Les couleurs sont injectées en variables CSS (`app/layout.tsx`) et exposées à Tailwind (`tailwind.config.ts`) et aux graphiques (`lib/theme.ts`). Aucune couleur en dur ailleurs.
- **Mode sombre** : jetons préparés et vérifiés (`dark`), appliqués sous `:root[data-theme="dark"]` — **non activé** pour l'instant.
- **Typographie** : `text-display` (indicateur principal), `text-h1`, `text-h2`, `text-h3`, `text-body`, `text-small`, `text-caption`. Montants en chiffres tabulaires, alignés à droite dans les tableaux.
- **Formats** (`lib/format.ts`, fr-BE) : `formatEur`, `formatEurSigned`, `formatPct`, `num` (à la place de `toFixed` dans les textes), `axisEuro` (notation compacte : axes de graphiques uniquement).
- Contrastes vérifiés par test (`tests/uiPhase.test.ts`).

## Composants (`components/ui/`)
| Composant | Rôle |
|---|---|
| `PageHeader` | Titre, contexte, période / action principale, actions secondaires dans un menu « ⋯ » (`menu`) |
| `PrimaryKpi`, `KpiRow`, `ChangeLine` (`Kpi.tsx`) | Indicateur principal : valeur sans couleur, variation (absolue + %, période de comparaison), statut de donnée |
| `StatusBadge` | En direct · VNI jj/mm · Périmé · Manuel · Estimation · Simulation · À vérifier · Manquant |
| `DataTable` | Tri (aria-sort), en-tête collant, nombres à droite, sous-total, fiches sur mobile ; `null` → « — » |
| `CurrencyInput` | Montant fr-BE ; vide = non renseigné (≠ 0 €) ; validation en ligne |
| `Drawer` | Panneau latéral (bas d'écran sur mobile), focus piégé, Échap |
| `Dialog` (`useConfirm`) | Confirmation accessible (pas de `window.confirm`) |
| `Toast` (`useToast`) | Retour éphémère dans l'application, jamais de montant |
| `InfoTip` | Explication contextuelle |
| `States` | Squelettes, états vides, erreurs |

## Graphiques (`components/charts/kit.tsx`)
- `ChartFrame` : titre, question à laquelle répond le graphique, résumé textuel, bascule **Voir les données** (tableau).
- `MoneyTooltip` : valeur exacte, période, statut ; « non disponible » pour une donnée manquante.
- `MONEY_AXIS` : axe en euros dont les graduations disparaissent en mode confidentialité (la forme et les % restent).
- Séries mensuelles : `lib/series.ts → fillMonthGaps` — un mois manquant est un **trou**, jamais un zéro ni un mois sauté.
- Comparaison de période : trait pointillé discret.

## Navigation (`lib/navigation.ts`)
Vue d'ensemble (Tableau de bord, Signaux, Revues) · Budget (Ce mois, Analyse, Récurrents) · Patrimoine (Synthèse, Investissements, Épargne-pension, Dettes, Succession) · Projeter (Objectifs, Simulateur, Fiscalité) · + Saisie (Ce mois-ci, Historique). Menu du compte : Paramètres, Catégories, Foyer, Paramètres fiscaux, Export, Admin.
- Mobile : barre du bas, 4 sections + bouton Saisie central.
- Période (`?periode=AAAA-MM`) et confidentialité (`?prive=1`) conservées d'une page à l'autre et visibles dans l'adresse.
- Palette de commandes : **Ctrl/⌘ + K**.
