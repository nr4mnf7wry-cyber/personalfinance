import { dbErrorCode, isConnectError, QUOTA } from "@/lib/server/dbError";
// Erreurs passagères de connexion (base serverless qui se réveille, connexions saturées quand une page lance
// plusieurs lectures en parallèle) : une lecture est retentée avant d'échouer. Une écriture n'est rejouée que si la
// requête n'a certainement pas atteint la base (connexion jamais ouverte, P1001 base injoignable, P2024 aucune
// connexion libre) : jamais de double écriture.
export const TRANSIENT_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024", "P2037"]);
const READS = new Set(["findMany", "findFirst", "findUnique", "findFirstOrThrow", "findUniqueOrThrow", "count", "aggregate", "groupBy"]);
const NOT_EXECUTED = new Set(["P1001", "P2024", "P2037"]);
// Refus définitifs : identifiants, base ou droits, quota — réessayer ne changerait rien
const FINAL = new Set([QUOTA, "P1000", "P1003", "P1010", "P1012"]);
const DELAYS = [200, 700];
const CONNECT_DELAYS = [250, 800, 2000]; // une connexion se libère en une à deux secondes

export async function withReadRetry<T>(op: string, run: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await run(); }
    catch (e) {
      const code = dbErrorCode(e), connect = isConnectError(e);
      const retryable = !FINAL.has(code) && (connect || (READS.has(op) ? TRANSIENT_CODES : NOT_EXECUTED).has(code));
      const delays = connect ? CONNECT_DELAYS : DELAYS;
      if (!retryable || i >= delays.length) throw e;
      await new Promise((r) => setTimeout(r, delays[i]));
    }
  }
}
