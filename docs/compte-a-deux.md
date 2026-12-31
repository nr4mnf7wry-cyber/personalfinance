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
| Charges fixes et variables | Une seule liste. À la fusion, deux charges de même nom deviennent une ligne ; leurs montants s'additionnent, sauf si la personne confirme que c'est la même charge. Fixe chez l'un et variable chez l'autre : une charge fixe. Voir « Même intitulé ». |
| Biens, prêts, comptes, placements, objectifs | « À qui » : l'un, l'autre, ou les deux. Obligatoire pour un nouveau bien, prêt, compte ou placement. |
| Patrimoine, plan, vue d'ensemble | Les deux ensemble par défaut ; un prénom au choix. |
| Vue d'un prénom | Ce qui est à la personne en entier + la moitié de ce qui est commun (charges comprises). Consultation seulement : on modifie dans « À deux ». |
| Impôts | Ceux de la personne connectée, tant que les deux n'ont pas donné leur accord. Ensuite : ensemble ou séparément, voir « Impôts à deux ». |
| Fiches de paie | Chacun les siennes. L'autre n'en voit jamais le détail par mois. |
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

## Même intitulé

- **À la fusion** (`lib/couple/dataset.ts`) : même nom (casse, accents et espaces ignorés) = une ligne, montants additionnés. Fixe chez l'un et variable chez l'autre → charge fixe (`sameGroup`), comme dans le plan. Qui a volontairement le nom dans les deux groupes garde ses deux lignes.
- **Planifiée par l'un, saisie par l'autre** (`missingCharges`) : la charge planifiée dirait à elle seule ce qui est dû. La part de l'autre est donc planifiée aussi : son montant habituel, sur ses propres mois ; le même jour ; à partir du premier mois commun. Comptes réunis avant cette version : fait une fois, à l'ouverture (`Household.chargesAt`), noté dans l'historique. Retirée ensuite, elle n'est pas recréée.
- **Liste du mois et Charges fixes** : une ligne par intitulé, au total ; les paiements dessous, une coche pour tous.
- **Payer une charge** ne reprend jamais, dans le total du mois, le montant qui paie celle de l'autre (`lib/calendar/month.undatedKept`).
- **Après la fusion** : une catégorie de même nom dans le même groupe est refusée. Même nom dans l'autre groupe : la Saisie propose « Réunir » ou « Garder séparées ». Renommer vers un nom déjà pris propose de réunir.
- **Renommer, changer de groupe, réunir** (`lib/server/categoryMove.ts`) : totaux, lignes datées, prévisions, charges fixes, objectifs et plan suivent, dans une seule transaction.
- **Plan** : les mois où une seule personne avait commencé ses saisies ne servent pas de base aux estimations (`lib/couple/coverage.ts`, `MonthActual.partial`).

## Impôts à deux

- **Accord de chacun** (`Household.taxSharing`, `lib/server/taxSharing.ts`). Rien par défaut. Sans les deux accords, `/api/tax/couple` répond 403 et la page reste personnelle. Retirer son accord ferme l'accès tout de suite et efface les calculs communs. Une séparation aussi. L'accord et le retrait sont notés dans l'historique, sans montant.
- **Ce que l'autre reçoit** : le profil fiscal, le cumul annuel des fiches de paie (pas les mois), les intérêts sans le nom des banques. Chacun ne modifie que son profil.
- **Ensemble** (`lib/tax/couple.ts`) : une déclaration commune, un profil à deux personnes, le même moteur. Un enfant, un bien ou un prêt déclaré par les deux compte une fois. Deux réponses différentes sont signalées.
- **Séparément** : deux déclarations, additionnées. La vue d'un prénom montre la sienne.
- **La loi** : déclaration commune pour les mariés et cohabitants légaux, sauf l'année du mariage, de la déclaration de cohabitation ou de la séparation ; sinon deux déclarations. L'autre calcul reste affichable, marqué « Simulation ». Sources lues le 31/12/2026 : SPF Finances « Mariage et cohabitation » (extrait), Wikifin « La fiscalité des personnes mariées » et « des cohabitants légaux ».
- **Exonérations personnelles** (dividendes, plus-values, épargne réglementée, épargne-pension) et seuil de la taxe sur les comptes-titres : calculés par personne, puis additionnés.
- **Quotient conjugal** : jamais appliqué s'il augmente l'impôt (SPF Finances). Paramètre `ipp.quotient.max` : 11 780 € pour les revenus 2026 (aussi Securex, 18/11/2026). Couples dont les deux ont l'âge de la pension : montant distinct, non paramétré.
- **Plan** : la régularisation retenue est toujours celle que prévoit la loi, et seulement si elle est complète.

## Fusion prévue plus tard : aperçu

- **Quand** : dès que les deux l'ont confirmée. Annulée, l'aperçu disparaît. Le jour venu, la vraie fusion repart des deux comptes d'origine.
- **Saisie et Ce mois** : à partir du premier mois commun, le mois s'affiche à deux. Avant, son propre compte. « Mon compte » montre et modifie le sien, ce mois-là aussi.
- **Patrimoine, Placements, Plan annuel, Projection** : à deux si on le choisit dans le menu. **Impôts, Vue d'ensemble, réglages** : toujours son compte.
- **Comment** (`lib/server/couplePreview.ts`) : une copie réunie, mêmes règles que la fusion (`mergeDatasets`), dans un espace jetable (`Household.previewUserId`). Refaite si l'un des deux comptes a changé (`previewHash`). Lecture seule : toute écriture est refusée par le serveur. Les comptes d'origine ne sont jamais modifiés.
- **Requêtes** : en-tête `x-preview`, avec la version de l'aperçu montré. L'aperçu et son compte ont des caches séparés (mois du calendrier, préférences et annulations compris : `accountKey`).
- **Rien n'attend** : un aperçu déjà prêt s'affiche tout de suite. Le serveur vérifie ensuite s'il est à jour (`stateOf` : une seule requête, empreinte calculée par la base, sans date de modification ni réglage d'affichage), au plus une fois par minute ou après une saisie ; s'il a changé, il est refait puis remplacé en entier. Le tout premier est préparé dès que la fusion est confirmée, avant qu'on l'ouvre. En échec, l'aperçu reste, avec « Pas à jour. Réessayer ».
- **Pas de verrou** : la copie est écrite à part, puis rendue visible seulement si rien n'a changé depuis (`updateMany` conditionnel). Une instance arrêtée en route n'en bloque pas une autre (`shortLocks`). L'aperçu remplacé reste lisible jusqu'au suivant.
- **Cours** : jamais recopiés dans l'aperçu ; lus dans les deux comptes (`previewTitles`). Pour la vraie fusion et la séparation, la base les recopie elle-même (`copyPrices`).

## Copie d'un compte (fusion, séparation)
Lecture en parallèle, hors transaction ; écriture d'un bloc ; juste avant de rendre la copie visible, l'empreinte des comptes d'origine est recalculée (`copying`) : un montant saisi entre-temps fait recommencer la copie, il n'est jamais perdu. Plusieurs onglets ou les deux personnes le jour prévu : une seule fusion, les autres reçoivent son résultat. `GET /api/couple` répond `due: true` tant qu'elle n'est pas faite ; la page redemande.
- **Montants habituels d'un mois lointain** (`lib/calendar/usual.ts`) : tirés des derniers mois connus. Avant, un mois à plus de six mois n'avait aucune estimation, compte seul compris.
