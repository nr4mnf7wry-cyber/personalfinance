# Sources de prix — choix, licences et limites

| Source | Utilisée pour | Identifiant | Fréquence | Licence / limites |
|---|---|---|---|---|
| **Saisie manuelle** (par défaut pour les fonds et l'épargne-pension) | VNI de fonds non cotés, valeur de relevé d'une assurance épargne-pension | — | manuelle | Aucune restriction. Source la plus fiable pour l'épargne-pension (relevés annuels/trimestriels). |
| **Cours de marché** (Yahoo Finance, Finnhub en secours) | Actions, ETF cotés | ticker avec suffixe de bourse (.BR, .AS, .PA, .DE, .MI, .L) | quotidien / différé | Yahoo Finance n'a pas d'API officielle : usage personnel uniquement, sans redistribution. Finnhub : clé gratuite, conditions Finnhub. Peut cesser de fonctionner sans préavis. |
| **EODHD** (optionnel) | VNI de fonds par ISIN | ISIN | quotidien (veille) | Licence « non professionnelle » : données réservées à l'usage personnel du titulaire de la clé, **affichage à d'autres personnes interdit**. Activée uniquement pour les comptes listés dans `EODHD_ALLOWED_EMAILS` (par défaut `ADMIN_EMAILS`). Un usage pour plusieurs utilisateurs exige un contrat commercial EODHD. |

## Pourquoi pas de lecture automatique des sites des gestionnaires
Les VNI publiées sur les sites des banques (Argenta, KBC, BNP Paribas Fortis, Belfius…) ne sont pas
fournies via une API ouverte ; les extraire automatiquement irait à l'encontre de leurs conditions
d'utilisation. La saisie manuelle (une VNI par mois suffit pour un suivi patrimonial) reste donc la
référence, complétée par EODHD lorsqu'une licence le permet.

## Variables d'environnement
- `FINNHUB_API_KEY` (optionnel)
- `EODHD_API_KEY` et `EODHD_ALLOWED_EMAILS` (optionnels)

## Règles appliquées par l'application
- Chaque prix est historisé (date, prix, devise, source) — la valeur à une date passée est reconstruite.
- Un prix saisi à la main est prioritaire sur la source automatique le même jour.
- Fraîcheur : périmé après 4 jours (cours), 7 jours (VNI quotidienne), 120 jours (valeur manuelle) ; réglable.
- Sans prix valide, la valeur de marché d'une position est « indisponible » ; la performance est
  calculée sur les autres positions, avec mention explicite des positions exclues.
