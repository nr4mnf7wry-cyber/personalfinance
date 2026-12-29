// Erreurs passagères de connexion (base serverless qui se réveille, pool saturé quand une page lance
// plusieurs lectures en parallèle) : une lecture est retentée deux fois avant d'échouer. Une écriture n'est
// rejouée que si la requête n'a certainement pas atteint la base (P1001 base injoignable, P2024 aucune
// connexion libre) : jamais de double écriture.
export const TRANSIENT_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024", "P2037"]);
const READS = new Set(["findMany", "findFirst", "findUnique", "findFirstOrThrow", "findUniqueOrThrow", "count", "aggregate", "groupBy"]);
const NOT_EXECUTED = new Set(["P1001", "P2024"]);
const DELAYS = [200, 700];

export async function withReadRetry<T>(op: string, run: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await run(); }
    catch (e) {
      const code = (e as { code?: unknown } | null)?.code;
      const retryable = typeof code === "string" && (READS.has(op) ? TRANSIENT_CODES.has(code) : NOT_EXECUTED.has(code));
      if (!retryable || i >= DELAYS.length) throw e;
      await new Promise((r) => setTimeout(r, DELAYS[i]));
    }
  }
}
