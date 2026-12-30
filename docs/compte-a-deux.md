# Compte à deux

Deux personnes gardent chacune leur connexion et partagent les mêmes données. Page : Paramètres › Compte à deux.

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

À deux = vue de l'un + vue de l'autre, au centime, pour le patrimoine, la saisie et le plan (tests/couple.test.ts). Exception :
la projection au-delà d'aujourd'hui, où le rendement attendu dépend de la composition du portefeuille de chaque vue.

## Données

- La fusion copie les deux comptes dans un espace commun (`User.isSpace`). Les comptes d'origine ne sont ni modifiés ni supprimés.
- `User.spaceId` dit où lire les données ; `Household.spaceUserId` désigne l'espace commun.
- `ownerId` (null = au couple) : Category, Transaction, Dividend, PrivateInvestment, Debt, BankAccount, Goal.
- Un doublon (maison, prêt, compte, charge) n'est compté une seule fois que si la personne le confirme.
- Un solde inconnu chez l'un rend le total à deux inconnu pour ce mois : jamais compté 0.
- La vue est appliquée par le serveur, à la lecture (`lib/couple/viewRows.ts`, `lib/prisma.ts`) : les pages n'ont rien à recalculer.
- Séparer : chacun repart avec sa vue (ce qui est à lui en entier, la moitié du commun).
- Restent dans les comptes d'origine : bilans de fin de mois et anciennes versions archivées du plan.

## Écritures simultanées

- La saisie du mois n'envoie que les lignes modifiées : elle n'écrase pas ce que l'autre vient de changer.
- Fusion ou séparation pendant qu'une page est ouverte : l'écriture est refusée et la page se met à jour (`x-space-changed`).
