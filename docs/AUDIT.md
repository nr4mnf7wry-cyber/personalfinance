# Audit du code — 20/12/2026 (avant refonte)

## Mesures de départ
| Mesure | Valeur |
|---|---|
| Fichiers TS/TSX (app, components, lib) | 212 |
| Lignes | 18 073 (lignes très longues : 1,09 Mo de code) |
| Composants dans `components/` (racine) | 49 fichiers à plat, sans dossiers par fonctionnalité |
| Code dupliqué (jscpd, ≥ 50 jetons) | 3,07 % — 89 clones, 732 lignes |
| JS partagé / page la plus lourde | 87,6 kB / Fiscalité 296 kB (70 kB propres) |
| Modules du domaine couverts par un test | 32 / 42 |
| Lighthouse mobile (perf / accessibilité) | Tableau de bord 77/100 · Patrimoine 70/92 · Analyse 69/96 · Fiscalité 66/95 |
| Mots visibles (24 pages principales) | voir `docs/metrics.md` |

## Constats
| Thème | Constat | Gravité | Action |
|---|---|---|---|
| Taille | 21 composants > 250 lignes ; 62 fonctions > 50 lignes (InputClient 593, DashboardAnalyse 506, computeTax 475) | Haute | Découper les plus gros (R6) |
| Formatage | 12 fichiers recréent `Intl.NumberFormat` / `toLocaleString` (eur, eur0, fmt, fmtVal…) à côté de `lib/format.ts` | Haute | Tout passer par `lib/format.ts` (R1) |
| Masquage | `Money` vit dans `BlurToggle.tsx` ; des montants en texte libre échappaient au masquage | Haute | Composant `Amount` unique dans le kit (R1) |
| Formulaires | 9 constantes de classe de champ différentes (`input`, `field`…) | Moyenne | `inputClass` partagé (R2) |
| API | 72 vérifications de session copiées dans les routes | Moyenne | `requireUser()` unique (R3) |
| Données | 27 composants appellent `fetch` directement, chacun avec sa gestion d'erreur | Moyenne | `lib/api.ts` + `useResource` (R4) |
| Code mort | `InsightsPanel.tsx`, `StatTile.tsx` (1 usage), exports inutilisés : `computeRunningBalance`, `momByCategory`, `CATEGORIES_HELP`, `WEALTH_PALETTE`, `WARNING`, `ADMIN`, `termOf` | Faible | Supprimer (R5) |
| Textes | Textes en dur dans tous les composants ; glossaire FR/NL/EN isolé et inutilisé (`lib/i18n/taxTerms.ts`) | Haute | i18n complet + base d'aide (Partie B) |
| Couleurs | Aucune couleur hexadécimale dans les composants ; l'échelle `gray-*` est déjà redéfinie par les jetons | OK | — |
| Typage | `strict` activé ; 266 `any` (surtout données d'API) | Moyenne | Typer les données partagées au fil des étapes |
| Outillage | Ni linter, ni format, ni CI | Moyenne | ESLint (ordre des imports) + CI GitHub (R9) |
| Performance | Fiscalité : schémas Zod et vue détaillée chargés côté client ; rien de virtualisé (listes courtes) | Moyenne | Séparer le schéma serveur (R8) |
| Dépendances | 11 en production, toutes utilisées ; `date-fns` n'est importé nulle part | Faible | Retirer `date-fns` (R5) |

## Plan de refonte (ordre, risque, effort)
| # | Étape | Risque | Effort |
|---|---|---|---|
| R1 | Formatage et masquage centralisés (`lib/format.ts`, `ui/Amount`) | Faible | S |
| R2 | Champs de formulaire partagés | Faible | S |
| R3 | `requireUser()` dans toutes les routes API | Moyen (sécurité : chaque route revue par tsc et tests) | M |
| R4 | Couche de données `lib/api.ts` + `useResource` | Moyen | M |
| R5 | Code mort et dépendance inutile | Faible | S |
| R6 | Découpage des plus gros composants et de `computeTax` | Moyen (chiffres comparés avant/après) | L |
| R7 | Dossiers par fonctionnalité | Faible (déplacements, tsc) | M |
| R8 | Allègement du paquet Fiscalité | Faible | S |
| R9 | ESLint + CI | Faible | S |

## Réalisé (20/12/2026)
| # | Étape | Résultat |
|---|---|---|
| R1 | Formatage et masquage | `lib/format.ts` seul ; `ui/Amount` remplace `Money` ; `ui/Masked` pour le texte libre |
| R2 | Champs | `ui/Field` (`inputClass`, `fieldBase`) |
| R3 | Authentification API | `requireUser()` dans toutes les routes |
| R4 | Données | `lib/api.ts` ; 118 appels directs remplacés |
| R5 | Code mort | `InsightsPanel`, `StatTile`, exports inutilisés, `date-fns`, glossaire isolé supprimés |
| R6 | Découpage | Assistant fiscal 480 → 74 lignes (+ 7 étapes), Fiscalité 281 → 97, Analyse 686 → 543, Vue d'ensemble 415 → 364 |
| R7 | Dossiers | `lib/{finance,tax,budget,fx,hooks,schemas,help,search,i18n}`, `components/{dashboard,budget,wealth,investments,planning,tax,settings,layout,help,ui}` |
| R8 | Paquet Fiscalité | 70 kB → 46 kB propres (vues secondaires chargées à la demande) |
| R9 | Outillage | ESLint (ordre et doublons d'imports) + CI GitHub (typecheck, lint, tests) |

## Restant (prochaines étapes proposées)
- Encore 13 fichiers > 250 lignes, dont `lib/tax/engine.ts` (couvert par 31 tests), `InputClient` et `DashboardAnalyse` : découpage en sous-composants.
- 27 appels `fetch` restants (formats multi-lignes ou réponses binaires) à passer par `lib/api.ts`.
- Textes : les phrases construites dans du code (gabarits, messages des signaux et revues dans `lib/`) ne sont pas encore dans les fichiers i18n.
- `any` : à typer à partir des données d'API partagées.
