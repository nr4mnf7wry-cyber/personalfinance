// Limitation des tentatives de connexion : au-delà de MAX_FAILURES échecs pour une même
// adresse sur la fenêtre glissante, la connexion est refusée jusqu'à expiration.
export const MAX_FAILURES = 8;
export const WINDOW_MS = 15 * 60_000;

export function isLocked(failureTimes: Date[], now: Date = new Date()): boolean {
  const since = now.getTime() - WINDOW_MS;
  return failureTimes.filter((d) => d.getTime() >= since).length >= MAX_FAILURES;
}

// Autres limites, même table LoginAttempt (colonne `email` = clé préfixée par le type de limite).
export const LIMITS = {
  login: { max: MAX_FAILURES, windowMs: WINDOW_MS },
  loginIp: { max: 30, windowMs: WINDOW_MS },
  register: { max: 5, windowMs: 60 * 60_000 },
  householdJoin: { max: 10, windowMs: WINDOW_MS },
} as const;
export type LimitKind = keyof typeof LIMITS;

/** Clé de comptage ; « login » garde l'adresse seule (compatibilité avec les lignes existantes). */
export const attemptKey = (kind: LimitKind, id: string) => (kind === "login" ? id : `${kind}:${id}`);

type AttemptDb = { loginAttempt: {
  create(a: { data: { email: string } }): Promise<{ id: string }>;
  count(a: { where: { email: string; createdAt: { gte: Date } } }): Promise<number>;
} };

/**
 * Enregistre la tentative PUIS compte (atomique sans verrou) : chaque insertion est vue par les
 * comptages suivants, donc au plus `max` requêtes simultanées passent. Renvoie l'id de la ligne
 * (à supprimer en cas de succès si la tentative ne doit pas compter).
 */
export async function hitLimit(db: AttemptDb, kind: LimitKind, id: string, now = Date.now()): Promise<{ locked: boolean; attemptId: string }> {
  const { max, windowMs } = LIMITS[kind];
  const key = attemptKey(kind, id);
  const row = await db.loginAttempt.create({ data: { email: key } });
  const n = await db.loginAttempt.count({ where: { email: key, createdAt: { gte: new Date(now - windowMs) } } });
  return { locked: n > max, attemptId: row.id };
}

/** Adresse IP du client (premier élément de x-forwarded-for), ou null si inconnue. */
export function clientIp(headers: Headers | Record<string, string | string[] | undefined> | undefined | null): string | null {
  if (!headers) return null;
  const get = (k: string) => (typeof (headers as Headers).get === "function" ? (headers as Headers).get(k) : (headers as Record<string, string | string[] | undefined>)[k]);
  const raw = get("x-forwarded-for") ?? get("x-real-ip");
  const first = (Array.isArray(raw) ? raw[0] : raw)?.split(",")[0]?.trim();
  return first ? first.slice(0, 64) : null;
}
