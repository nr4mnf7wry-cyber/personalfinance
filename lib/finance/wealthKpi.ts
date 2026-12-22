import type { KpiChange } from "@/components/ui/Kpi";
import type { DataStatus } from "@/components/ui/StatusBadge";
import { MONTH_LABELS } from "@/lib/budget/categories";

// Variation du patrimoine net : valeur actuelle vs fin du mois précédant le dernier solde connu,
// calculée par snapshot.netWorthAt (même définition). Jamais affichée si une des deux valeurs manque.
export function wealthChange(s: any): KpiChange {
  const ref: Date = s.referenceDate;
  const d = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
  const label = `depuis fin ${MONTH_LABELS[d.getMonth()].toLowerCase()}`;
  if (s.liquidBalance == null) return { abs: null, pct: null, label, unavailable: "solde du dernier mois non saisi" };
  const prev = s.netWorthAt(d.getFullYear(), d.getMonth() + 1);
  if (prev.value == null) return { abs: null, pct: null, label, unavailable: prev.reason };
  // comparaison à périmètre égal : les lots non acquis (option) ne sont pas dans l'historique
  const current = s.totalWealth - (s.includeUnvested ? s.employer.unvestedValue : 0);
  const abs = current - prev.value;
  return { abs, pct: Math.abs(prev.value) > 1 ? (abs / Math.abs(prev.value)) * 100 : null, label: prev.complete ? label : `${label} (${prev.reason})` };
}

export function wealthStatus(s: any): { status: DataStatus } | undefined {
  if (s.valuationBasis !== "market") return undefined;
  const m = s.marketValueInfo;
  if (m.excluded.length || m.unpriced.length) return { status: "check" };
  if (m.stale.length) return { status: "stale" };
  return undefined;
}
