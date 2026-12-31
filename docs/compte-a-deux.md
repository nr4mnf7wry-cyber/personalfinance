# Compte à deux

Deux personnes gardent chacune leur connexion et partagent les mêmes données. Page : Paramètres › Compte à deux.

## Date de début

La personne qui propose choisit un mois (« À partir de ») : passé, en cours ou à venir. Les deux le voient avant de confirmer ; il se change ensuite dans Paramètres › Compte à deux (mois passé ou en cours), avec une trace dans l'historique.

| | Avant ce mois | À partir de ce mois |
| --- | --- | --- |
| Dépenses | Chacun les siennes, telles qu'il les avait saisies | Communes : la moitié chacun dans la vue d'un prénom |
| Biens, prêts, comptes | À qui ils étaient avant la fusion | Réponse à « À qui ? » |
| Déclaré par les deux (« Le même ») | Déjà commun, moitié chacun | Commun |
| Revenus, placements | À leur propriétaire | À leur propriétaire |

- Ce qui est détenu change de part à la dernière fin de mois d'avant : c'est l'état d'ouverture du premier mois commun.
- Dans la vue d'un prénom, ce passage est montré à part (« Mise en commun ») : ni épargne, ni gain, ni perte. Il s'annule entre les deux prénoms.
- Le plan compte tous les mois à la règle d'après, pour comparer l'année en cours et les suivantes à règle égale.
- Date à venir : les réponses sont gardées et chacun reste dans son compte. La fusion se fait à la première ouverture du site à partir du 1er du mois. Un doublon possible apparu entre-temps est signalé, jamais réuni d'office. Chacun peut annuler jusque-là.
- Avant / après (Vue d'ensemble) : moyennes par mois des 12 mois précédents et des mois complets depuis. À deux, un mois d'avant compte seulement si les deux l'ont saisi. Les courbes portent un repère « À deux ».

## Règles

| Sujet | Règle |
| --- | --- |
| Revenus | Un propriétaire par catégorie de revenu : rangés sous chaque prénom dans la Saisie. |
| Charges fixes et variables | Une seule liste. À la fusion, deux charges de même nom deviennent une ligne ; leurs montants s'additionnent, sauf si la personne confirme que c'est la même charge. |
| Biens, prêts, comptes, placements, objectifs | « À qui » : l'un, l'autre, ou les deux. Obligatoire pour un nouveau bien, prêt, compte ou placement. |
| Patrimoine, plan, vue d'ensemble | Les deux ensemble par défaut ; un prénom au choix. |
| Vue d'un prénom | Ce qui est à la personne en entier + la moitié de ce qui est commun (charges comprises). Consultation seulement : on modifie dans « À deux ». |
| Impôts, fiches de paie | Toujours ceux de la personne connectée. Jamais visibles par l'autre, jamais dans l'historique, jamais dans le plan à deux. |
| Historique | Chaque ajout, modification et suppression : qui, quand, avant, après. Deux corrections de la même ligne par la même personne en moins de 10 minutes = une ligne. |

À deux = vue de l'un + vue de l'autre, au centime, pour le patrimoine, la saisie et le plan (tests/couple.test.ts, tests/couple-date.test.ts). Exception :
la projection au-delà d'aujourd'hui, où le rendement attendu dépend de la composition du portefeuille de chaque vue.

## Données

- La fusion copie les deux comptes dans un espace commun (`User.isSpace`). Les comptes d'origine ne sont ni modifiés ni supprimés.
- `User.spaceId` dit où lire les données ; `Household.spaceUserId` désigne l'espace commun.
- `ownerId` (null = au couple) : Category, Transaction, Dividend, PrivateInvestment, Debt, BankAccount, Goal.
- Un doublon (maison, prêt, compte, charge) n'est compté une seule fois que si la personne le confirme.
- Un solde inconnu chez l'un rend le total à deux inconnu pour ce mois : jamais compté 0. Exception : une personne sans aucun compte ni solde (compte neuf), dont le passé n'attend rien.
- La vue est appliquée par le serveur, à la lecture (`lib/couple/viewRows.ts`, `lib/prisma.ts`) : les pages n'ont rien à recalculer.
- `pastOwnerId`, `MonthEntry.pastShare`, `MonthFlow.past` : à qui était chaque ligne avant. Une dépense ajoutée après coup dans un mois d'avant revient à la personne qui la saisit.
- Séparer : chacun repart avec sa vue (ses dépenses d'avant, ce qui est à lui en entier, la moitié du commun). Biens, prêts et comptes gardent alors leur part actuelle à toutes les dates.
- Restent dans les comptes d'origine : bilans de fin de mois et anciennes versions archivées du plan.

## Écritures simultanées

- La saisie du mois n'envoie que les lignes modifiées : elle n'écrase pas ce que l'autre vient de changer.
- Fusion ou séparation pendant qu'une page est ouverte : l'écriture est refusée et la page se met à jour (`x-space-changed`).
