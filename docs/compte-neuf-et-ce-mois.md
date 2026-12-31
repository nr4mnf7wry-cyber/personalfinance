# Compte neuf, « Ce mois » et réel écrit à la main

## Ce mois et Saisie : un seul calcul (`lib/calendar/month.ts`)

| Terme | Règle | Affiché comme estimé |
|---|---|---|
| Revenus | Mois terminé : ce qui est reçu. Sinon : le montant attendu indiqué, ou le reçu + prévu s'il est plus élevé. Rien d'indiqué : reçu + prévu + revenus habituels pas encore reçus | oui, tant qu'un revenu habituel ou prévu n'est pas reçu |
| Charges fixes | Saisies + planifiées pas encore payées + habituelles ni saisies ni planifiées | oui, si une charge habituelle y entre |
| Épargne visée | Confirmée, sinon capacité du mois du plan actif, sinon versements prévus des objectifs | — |

**Une charge planifiée n'est comptée qu'une fois** (`settleOccurrences`). Elle est payée si une ligne datée lui est liée, si une
ligne datée de sa catégorie a le même montant, ou si le total du mois de sa catégorie est déjà saisi. Dans ce dernier cas, le
montant saisi remplace la prévision ; avec plusieurs charges dans la catégorie, il paie celle du même montant, sinon dans
l'ordre des dates. La payer dans le calendrier lui donne une date sans l'ajouter une seconde fois (`absorbUndated`).

**Montants habituels** (`lib/calendar/usual.ts`) : catégories présentes dans plus de la moitié des 3 derniers mois terminés
(6 mois en arrière au plus) ; montant = la valeur du milieu, jamais une moyenne gonflée par une prime. Un montant saisi, même 0
(« pas ce mois-ci »), remplace l'estimation. Jamais pour un mois terminé.

**Doubles déjà enregistrés** : le même montant dans la part sans date et dans un paiement daté est signalé (« Comptées deux
fois ») et retiré d'un clic seulement (`/api/days/doubles`).

**Totaux du mois** : une charge annuelle, trimestrielle ou terminée ne se reporte plus sur le mois suivant (`prefill.ts`).

## Plan annuel : le réel de l'année N à la main

- La colonne de l'année en cours est modifiable. Le montant écrit remplace l'atterrissage calculé et sert de base aux années
  suivantes ; le montant des saisies reste visible dessous. Aucun mois n'est inventé.
- Enregistré avec la version du plan : cellule de l'année N (`overridden`, `userValue`), à côté du montant calculé (`refValue`).
- Compte neuf : ses catégories sont des lignes au montant inconnu. À deux, celles de la personne qui commence aussi.
- Sans aucun revenu dans le plan, la capacité d'épargne est inconnue (pas « moins les charges »).
- Avant le mois de préparation, sans plan pour l'année en cours, celui-ci est proposé d'abord (réel = l'année passée).

## Compte à deux avec une personne qui commence

- Son passé n'a pas de solde à attendre : le patrimoine passé reste celui de l'autre. La migration
  `20261231160000_soldes_compte_neuf` rétablit ces totaux dans les comptes déjà réunis, si le détail du mois n'a pas changé.
- L'état (proposition reçue, envoyée, date prévue) est affiché à la place du sélecteur de compte.
