# Patrimoine = actifs − dettes

Source unique des calculs : `lib/finance/assets.ts`, `lib/finance/wealth.ts`, `lib/finance/wealthLines.ts`, `lib/plan/planProjection.ts`. Tests : `tests/actifs.test.ts`, `tests/plan-D.test.ts`.

| Notion | Règle |
| --- | --- |
| Actif saisi à la main | `PrivateInvestment` (type, prix et date d'achat, estimations, évolution par an, part détenue). Compte de la date d'achat à la date de vente. |
| Valeur dans le temps | Ligne droite entre deux montants connus (achat, estimations) ; après le dernier, évolution annuelle saisie. Sans pourcentage : stable. Jamais de taux par défaut. |
| Prêt | `Debt`, relié à l'actif qu'il finance (`assetId`). Dû dès sa date de début ; capital restant dû selon l'échéancier. Sans actif : sa propre ligne. |
| Valeur affichée | Toujours la valeur actuelle. Titre sans cours : prix d'achat, signalé « à compléter ». |
| Mouvement | Δ patrimoine net = épargné + valeur des actifs + dettes remboursées (exact, `wealthMoves`). Cours manquant : épargné et valeur « à compléter ». |
| Projection | Comptes et placements simulés, chaque actif selon son évolution, dettes selon l'échéancier. Au-delà du plan : épargne annuelle affichée et modifiable. |
| Foyer | Placements au prix d'achat (les cours des autres membres ne sont pas lus). |

Migration `20261230200000_actifs_prets` : ajouts seulement. `PrivateInvestment.expectedReturnPct` est conservé en base mais n'est plus utilisé.

Règle d'interface : un nom, un montant, une date. Pas de phrase d'explication dans les pages ; les définitions sont dans l'aide.
