# Flux, Projets & objectifs, salaire → fiscalité

## Flux du mois (`lib/flux/flow.ts`, source unique)

| Ligne | Définition | Source |
|---|---|---|
| Revenus nets | somme des lignes « revenus » saisies du mois | + Saisie |
| − Charges fixes | saisies du mois ; sinon le montant que vous avez **confirmé ou corrigé** ; sinon la prévision des Récurrents (« Prévu · à confirmer ») | + Saisie · Flux · Récurrents |
| = Disponible | revenus nets − charges fixes | calcul |
| − Dépenses variables | lignes « variables » saisies à ce jour | + Saisie |
| − Épargne saisie | lignes « épargne » du mois (investissements, épargne-pension) | + Saisie |
| − Versements prévus | versements mensuels des objectifs actifs **sauf** ceux financés par « investissements » ou « épargne-pension » (déjà dans l'épargne saisie : jamais comptés deux fois) | Projets & objectifs |
| = Reste libre | Disponible − variables − épargne − versements prévus | calcul |

Un terme inconnu rend le résultat inconnu (affiché « — » avec la raison) : rien n'est remplacé par zéro.
« + Saisie » reste le seul endroit où l'on saisit des montants réels. Un mois passé et non réparti propose :
« Il vous reste X €. Répartir vers : [objectifs] / Laisser sur le compte » → montants mis de côté (source « répartition »).

**Capacité d'épargne** (faisabilité des objectifs) = valeur saisie dans Hypothèses, sinon épargne réelle moyenne
(variation des soldes + net investi) des 6 derniers mois complets avec soldes (`averageRealSavings`, lib/plan/assumptions.ts).
Moins de 3 mois connus → inconnue.

**Limites indicatives** : facultatives, catégories variables uniquement, simple barre (« Proche du repère », « Au-delà du repère »).

## Objectifs (`lib/goals/current.ts`, `lib/goals/verdict.ts`, plan : `lib/fplan/goalOutcomes.ts`)

| Type | Cible | Montant actuel (mode automatique) |
|---|---|---|
| Projet | fixe | somme des montants mis de côté |
| Réserve | fixe, ou N mois × charges fixes moyennes (3 à 6 mois) | dernier solde de fin de mois saisi |
| Patrimoine long terme | fixe | valeur de marché des investissements (ou de l'épargne-pension) — inconnue si un prix manque |
| Remboursement de dette | fixe, ou montant emprunté | capital remboursé = emprunté − solde restant |

Mode manuel : le montant que vous saisissez. **Financement : le plan pluriannuel** (Plan › Plan annuel) est la seule
entrée : versements = allocation de la capacité d'épargne du plan (ordre des réglages, objectifs par priorité), croissance des
objectifs d'investissement = Hypothèses partagées ; par objectif : financé par année, année d'atteinte, probabilité Monte
Carlo (objectifs d'investissement), statut (dans les temps / à risque / hors de portée), écart et options (« +120 €/mois en
2027 », « reporter à 2030 », « réduire Plaisir de 8 % ») — `lib/fplan/goalOutcomes`, `lib/hooks/usePlanGoals`. Plus de
versement mensuel ni de rendement propre à saisir. L'ancien calcul à intérêts composés est archivé dans `lib/goals/legacy/`
pour la seule comparaison unique « Nouvelles dates prévues » (ancienne date vs année du plan, préférence
`goalsPlanMigrationSeenAt`) ; cibles, dates et montants mis de côté sont conservés.

Projets : sous-budgets, dépenses liées par le champ **Projet** d'une ligne de la Saisie (menu ⋯) ou automatiquement par la
**catégorie liée** ; statut En préparation → Financement → Dépenses en cours → Clôturé. La clôture fige prévu vs réel
(`closingSummary`) puis archive. Supprimer un projet ne supprime aucune dépense (le lien est seulement retiré).

Liens : carte « Disponible ce mois » et « Objectif principal » (Vue d'ensemble), revue mensuelle (« Mariage : 62 %, dans
les temps »), signaux « Réserve sous le seuil » et « Objectif en retard ».

## Migration `20261222090000_flux_goals_salary` (additive, réversible)

- Ajoute des colonnes à `Goal`, `Category`, `MonthEntry` et les tables `GoalLine`, `GoalContribution`, `MonthFlow`, `SalaryLedger`.
- Budgets existants : `Category.monthlyBudget` **n'est pas modifié**. Variables → `softLimit` = ce budget, activé.
  Fixes → `archivedBudget` (visible dans Flux › « Anciens budgets des charges fixes »).
- Objectifs existants → projets à cible fixe (montant actuel : montants mis de côté, 0 au départ — l'ancienne règle
  « actifs totaux » est abandonnée, elle mélangeait tous les objectifs ; passez en mode manuel si besoin).
- Catégories du type « mariage / voyage / travaux » : proposées comme projet, à confirmer (Flux).
- Annulation : `rollback.sql` dans le dossier de la migration.

## Salaire → fiscalité (`lib/tax/salary.ts`)

- Saisie : sous chaque revenu « salaire », champ **Brut** (« Reprendre X € ? » depuis le mois précédent), type de mois
  (salaire, pécule de vacances, 13e mois, prime collective, arriérés) et ligne discrète « Précompte estimé · ONSS ».
- ONSS = brut × `ssc.employee.rate` (mois normaux, 13e mois, arriérés) ; pécule et prime collective : « À vérifier »
  sans fiche de paie. Imposable = brut − ONSS + avantages. Précompte déduit = brut − ONSS − CSSS − autres retenues +
  indemnités nettes − net perçu (net = Saisie). Sans fiche de paie la CSSS est inconnue : l'estimation l'inclut (signalé).
- Contrôle théorique : formule-clé (paramètres `pp.*`, annexe III AR/CIR 92). **Ces paramètres sont livrés vides** : l'annexe
  III 2026 a changé trois fois (1er janvier, 1er août, 1er novembre) et aucun montant n'est repris d'une source secondaire.
  Tant qu'ils sont vides : « Barème du précompte non renseigné », pas d'écart calculé.
- Au-delà de 25 € (tolérance d'affichage) : « Écart non expliqué » + liste des causes probables. Une estimation **n'entre
  jamais** dans « précompte payé » sans fiche de paie ou confirmation explicite (case à cocher).
- Fiche fiscale : les champs salariés **vides** du profil sont complétés (brut, ONSS, précompte si tous les mois sont
  payés/confirmés). Projection : montant reporté = Σ mois normaux + Σ mois particuliers × m/12, pour que la projection
  du moteur (× 12/m) compte les mois particuliers une seule fois. Vos saisies manuelles ne sont jamais écrasées.
- Fin d'année : comparaison avec la fiche 281.10. Catégories → fiscalité (crèche, dons, épargne-pension, loyers perçus,
  intérêts) : suggestion unique, totaux « À vérifier ».
- Données chiffrées (`SalaryLedger.dataEnc`), strictement personnelles, jamais partagées avec le foyer, effaçables (DELETE).
