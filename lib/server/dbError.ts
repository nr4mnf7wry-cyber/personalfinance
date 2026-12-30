// Code technique d'une erreur de base, le même partout (nouvel essai, journal, message à l'écran).
// Prisma range le code à deux endroits : `code` pour une requête refusée, `errorCode` pour une connexion impossible
// (PrismaClientInitializationError). Ce second cas n'était pas lu : la panne n'était jamais retentée ni nommée.
type Raw = { code?: unknown; errorCode?: unknown; name?: unknown; message?: unknown } | null | undefined;

export const QUOTA = "QUOTA";
const BY_MESSAGE: [RegExp, string][] = [
  [/planLimitReached/i, QUOTA], // offre de la base épuisée pour le mois : inutile de réessayer
  [/too many (database )?(connections|clients)|remaining connection slots|max_client_conn/i, "P2037"],
  [/can't reach database|connection refused|ECONNREFUSED|ENOTFOUND/i, "P1001"],
  [/timed out/i, "P1002"],
];

/** Code court (P1001, P2037, QUOTA…), sinon le nom de l'erreur. Le message d'origine n'est jamais renvoyé. */
export function dbErrorCode(err: unknown): string {
  const e = err as Raw;
  const message = typeof e?.message === "string" ? e.message : "";
  if (/planLimitReached/i.test(message)) return QUOTA;
  if (typeof e?.code === "string") return e.code;
  if (typeof e?.errorCode === "string") return e.errorCode;
  if (isConnectError(err)) { const m = BY_MESSAGE.find(([re]) => re.test(message)); if (m) return m[1]; }
  return typeof e?.name === "string" ? e.name : "inconnue";
}

/** La connexion n'a pas pu s'ouvrir : aucune requête n'est partie, une écriture peut donc être rejouée sans doublon. */
export function isConnectError(err: unknown): boolean {
  return (err as Raw)?.name === "PrismaClientInitializationError";
}
