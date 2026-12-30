import type { KpiChange } from "@/components/ui/Kpi";
import type { DataStatus } from "@/components/ui/StatusBadge";
import { MONTH_LABELS } from "@/lib/budget/categories";
import { poolsBetween } from "@/lib/finance/wealthLines";

// Variation du patrimoine net : valeur au dernier solde connu (`wealthAsOf`) vs fin du mois précédent,
// calculée par snapshot.netWorthAt (même définition, lib/finance/wealth). Jamais affichée si une des deux valeurs manque.
export function wealthChange(s: any): KpiChange {
  const ref: Date = s.liquidBalance != null && s.wealthAsOf ? s.wealthAsOf : s.referenceDate;
  const d = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
  // Vue d'un prénom d'un compte à deux : le mois où les biens passent au couple, la variation le dit
  const pooled = s.wealthData && poolsBetween(s.wealthData, { year: d.getFullYear(), month: d.getMonth() + 1 }, { year: ref.getFullYear(), month: ref.getMonth() + 1 });
  const label = `depuis fin ${MONTH_LABELS[d.getMonth()].toLowerCase()}${pooled ? ", mise en commun comprise" : ""}`;
  if (s.liquidBalance == null) return { abs: null, pct: null, label, unavailable: "solde du dernier mois non saisi" };
  const prev = s.netWorthAt(d.getFullYear(), d.getMonth() + 1);
  if (prev.value == null) return { abs: null, pct: null, label, unavailable: prev.reason };
  // comparaison à périmètre égal : les lots non acquis (option) ne sont pas dans l'historique
  const current = s.totalWealth - (s.unvestedIncluded ?? (s.includeUnvested ? s.employer.unvestedValue : 0));
  const abs = current - prev.value;
  return { abs, pct: Math.abs(prev.value) > 1 ? (abs / Math.abs(prev.value)) * 100 : null, label };
}

export function wealthStatus(s: any): { status: DataStatus } | undefined {
  const m = s.marketValueInfo;
  if (!m) return undefined;
  if (m.excluded.length || m.unpriced.length) return { status: "check" };
  if (m.stale.length) return { status: "stale" };
  return undefined;
}

