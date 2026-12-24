// Épargne du mois face à l'épargne visée. L'épargne n'est pas un poste saisi : elle se mesure
// (Δ liquidités + argent propre investi net, lib/savings/savings.ts) une fois le solde de fin de mois connu.
export type SavingsStatus =
  | { kind: "reached"; realised: number; target: number; over: number }
  | { kind: "short"; realised: number; target: number; missing: number }
  | { kind: "no_target"; realised: number }
  | { kind: "pending"; target: number | null; reason: string };

export function savingsStatus(realised: number | null, target: number | null, reason: string | null): SavingsStatus {
  if (realised == null) return { kind: "pending", target, reason: reason ?? "Solde de fin de mois non confirmé" };
  if (target == null || target <= 0) return { kind: "no_target", realised };
  const d = Math.round((realised - target) * 100) / 100;
  return d >= 0 ? { kind: "reached", realised, target, over: d } : { kind: "short", realised, target, missing: -d };
}
