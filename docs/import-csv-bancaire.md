# Import de relevés bancaires (CSV) — évaluation et conception

Statut : **conçu, non implémenté** (décision volontaire, voir « Pourquoi pas maintenant »).

## Objectif
Importer les transactions d'un relevé, les classer automatiquement, et les **agréger dans les
catégories mensuelles existantes** — sans remplacer la saisie manuelle des totaux.

## Modèle de données proposé (additif, aucune table existante modifiée)
```
BankTransaction
  id, userId, accountLabel?, date, amount (signé), currency,
  description (brute), counterparty?, 
  fingerprint  -- hash(date|montant|description normalisée|compte) : détection des doublons
  categoryId?  -- classification (nullable = à classer)
  source       -- "csv:<nom du fichier>"
  importId, createdAt
  @@unique([userId, fingerprint])

CategoryRule
  id, userId, pattern (texte ou expression), categoryId, priority
```

## Flux
1. **Dépôt du fichier** → détection du format (séparateur, colonnes date/montant/libellé,
   formats belges courants : Belfius, KBC, ING, BNP Paribas Fortis, Revolut).
2. **Aperçu** : transactions proposées avec leur catégorie (règles de l'utilisateur, puis
   historique des libellés déjà classés). Les doublons (empreinte déjà connue) sont signalés
   et exclus par défaut.
3. **Revue** : l'utilisateur corrige les catégories ; chaque correction peut devenir une règle.
4. **Agrégation** : par mois et par catégorie, la somme alimente `MonthEntry`.
   - si le mois a déjà un montant saisi à la main, l'écart est affiché et l'utilisateur choisit
     (garder la saisie / remplacer par l'import) — jamais d'écrasement silencieux ;
   - les transactions restent consultables (recherche, détail d'une catégorie).
5. **Annulation** : un import se supprime en bloc (`importId`), et les agrégats sont recalculés.

## Ce que cela débloque ensuite
Recherche de transactions, détection fine des abonnements (par contrepartie et non plus par
catégorie), rythme de dépense en cours de mois, analyse détaillée des flux.

## Pourquoi pas maintenant
- La base de calcul vient d'être stabilisée (définition unique de l'épargne, valorisation,
  taux de change) : l'import doit s'appuyer dessus, pas évoluer en même temps.
- L'agrégation touche directement les montants mensuels ; elle exige une revue utilisateur
  et une annulation fiables avant toute mise en production.
- Estimation : 1 migration additive, 1 analyseur CSV sans dépendance, 3 écrans (dépôt,
  revue, historique des imports), tests sur des fichiers anonymisés de chaque banque visée.
