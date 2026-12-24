// Liste d'emails admin définie via la variable d'environnement ADMIN_EMAILS
// (séparés par des virgules), plutôt qu'un flag en base — évite qu'un bug applicatif
// puisse accorder ce statut à quelqu'un ; seul quelqu'un ayant accès aux variables
// d'environnement Vercel peut le faire.
export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(email.toLowerCase());
}

const listOf = (raw: string | undefined) => (raw ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

/**
 * Adresse donnant un rôle (ADMIN_EMAILS, EODHD_ALLOWED_EMAILS) : réservée, l'inscription libre la
 * refuse — sinon n'importe qui pourrait créer le compte d'une adresse admin encore inutilisée.
 * Le compte d'une telle adresse se crée en la retirant le temps de l'inscription.
 */
export function isReservedEmail(email?: string | null): boolean {
  if (!email) return false;
  const e = email.trim().toLowerCase();
  return listOf(process.env.ADMIN_EMAILS).includes(e) || listOf(process.env.EODHD_ALLOWED_EMAILS).includes(e);
}
