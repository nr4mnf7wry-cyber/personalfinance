// Limitation des tentatives de connexion : au-delà de MAX_FAILURES échecs pour une même
// adresse sur la fenêtre glissante, la connexion est refusée jusqu'à expiration.
export const MAX_FAILURES = 8;
export const WINDOW_MS = 15 * 60_000;

export function isLocked(failureTimes: Date[], now: Date = new Date()): boolean {
  const since = now.getTime() - WINDOW_MS;
  return failureTimes.filter((d) => d.getTime() >= since).length >= MAX_FAILURES;
}
