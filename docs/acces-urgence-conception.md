# Accès d'urgence (« personne de confiance ») — dossier de conception

**Statut : NON IMPLÉMENTÉ — en attente de validation de la conception de sécurité.**
Aucune ligne de code de ce document n'existe dans l'application.

## Objectif
Permettre à une personne désignée d'accéder en lecture au dossier familial (module Succession uniquement) si le titulaire est décédé ou durablement incapable, sans jamais affaiblir la sécurité du compte en temps normal.

## Principes
1. **Lecture seule, périmètre minimal** : uniquement l'inventaire succession (pas le budget, pas les investissements détaillés, pas les paramètres).
2. **Jamais d'accès immédiat** : délai d'attente + possibilité pour le titulaire de refuser.
3. **Révocable à tout moment** par le titulaire, avec effet immédiat (sessions de la personne de confiance invalidées).
4. **Tout est journalisé** (journal inaltérable, visible par le titulaire).
5. **Aucune donnée sensible dans les e-mails** : les notifications ne contiennent ni montant, ni nom d'institution, ni bénéficiaire — seulement « une action est requise, connectez-vous ».

## Flux proposé
1. **Désignation** : le titulaire saisit l'e-mail de la personne de confiance et choisit un délai d'attente (7, 14 ou 30 jours). La personne reçoit une invitation, crée son propre compte (mot de passe propre, jamais partagé) et accepte.
2. **Demande d'accès** : la personne de confiance clique « Demander l'accès d'urgence » et indique un motif.
3. **Période de contestation** : le titulaire est averti immédiatement (in-app + e-mail sans contenu sensible), puis à J+1, mi-parcours et J-1. Une seule connexion du titulaire suffit à voir la demande ; « Refuser » l'annule.
   - Option : la demande est aussi annulée automatiquement si le titulaire se connecte pendant la période (preuve d'activité).
4. **Ouverture** : à l'expiration sans refus, la personne de confiance obtient un accès lecture au module Succession.
5. **Révocation** : le titulaire peut révoquer à tout moment ; la personne de confiance peut renoncer.

## Chiffrement
Problème : les champs sont chiffrés avec une clé serveur (`FIELD_ENCRYPTION_KEY`). L'accès d'urgence n'ajoute pas de nouvelle clé dans cette version : la protection repose sur le contrôle d'accès serveur + délai. Évolution possible (à valider) : chiffrement par utilisateur avec clé dérivée, et dépôt d'une copie de la clé chiffrée pour la personne de confiance (schéma type « key escrow ») — plus robuste mais plus complexe et risque de perte de données si mal implémenté.

## Modèle de données envisagé
- `TrustedContact` (ownerId, contactUserId, waitDays, status: invited|active|revoked, createdAt)
- `EmergencyRequest` (trustedContactId, reason, requestedAt, opensAt, status: pending|denied|granted|cancelled, decidedAt)
- `AuditLog` (userId, actorId, action, at, ip tronquée) — append-only.

## Risques et parades
| Risque | Parade |
|---|---|
| Personne de confiance malveillante | Délai + notifications multiples + refus en un clic + journal |
| Compte de la personne de confiance piraté | Même délai ; 2FA recommandée (à prévoir avant ouverture du module) |
| Titulaire sans accès à ses e-mails | Notifications in-app ; délai long par défaut (14 j) |
| Fuite via notification | Aucune donnée dans les e-mails |
| Contestation légale (héritiers) | L'outil n'a aucune valeur juridique ; renvoi au notaire |

## Prérequis avant implémentation
- Validation de ce document.
- Envoi d'e-mails transactionnels (fournisseur à choisir — aucune notification externe n'existe aujourd'hui).
- 2FA pour les comptes concernés.
- Tests : délai, refus, révocation, journalisation, absence de données sensibles dans les notifications.
