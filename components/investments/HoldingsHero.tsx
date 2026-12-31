"use client";
// Panneau commun aux Placements, à l'Épargne-pension et aux Actions de l'employeur : valeur au dernier cours, gain face à
// ce qui a été payé, courbe valeur / argent investi. Mêmes calculs que le patrimoine (lib/finance/valuation, lots).
import { useMemo } from "react";
import Signed from "@/components/ui/Signed";
import Statement from "@/components/ui/Statement";
import AssetsDebtsChart from "@/components/wealth/AssetsDebtsChart";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { lotMethods, netContributionsUntil } from "@/lib/finance/lots";
import { realizedResults } from "@/lib/finance/portfolioPerformance";
import { portfolioAt, type HoldingValue } from "@/lib/finance/valuation";
import { monthEnd } from "@/lib/finance/wealth";
import { formatDate, formatPct } from "@/lib/format";
import { rateOf } from "@/lib/fx/rates";
import type { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

type S = ReturnType<typeof useWealthSnapshot>;
export type ScopeKind = "listed" | "pension" | "employer";
export type Scope = { items: HoldingValue[]; tx: any[]; value: number; cost: number; gain: number | null; missing: HoldingValue[]; stale: HoldingValue[]; oldest: string | null };

/** Positions d'un périmètre : chaque titre dans un seul (épargne-pension, puis employeur, puis placements), comme lib/finance/wealthLines. */
export function scopeOf(s: S, kind: ScopeKind): Scope {
  const pension = new Set(s.instruments.filter((i) => i.isPensionSavings).map((i) => i.id)); const employer: Set<string> = s.employer.instrumentIds;
  const is = (key: string) => (pension.has(key) ? "pension" : employer.has(key) ? "employer" : "listed") === kind;
  const items = s.portfolio.items.filter((i) => is(i.key)); const valued = items.filter((i) => i.valueEur != null);
  // sans cours : compté à son prix d'achat et signalé, comme dans le patrimoine net
  const value = items.reduce((a, i) => a + (i.valueEur ?? i.costEur ?? 0), 0); const cost = items.reduce((a, i) => a + (i.costEur ?? 0), 0);
  const complete = items.length > 0 && items.every((i) => i.valueEur != null && i.costEur != null);
  return { items, tx: s.transactions.filter((t: any) => is(t.instrumentId ?? t.ticker)), value, cost, gain: complete ? value - cost : null, missing: items.filter((i) => i.valueEur == null), stale: items.filter((i) => i.status === "stale"),
    oldest: valued.map((i) => i.price?.date).filter((d): d is string => !!d).sort()[0] ?? null };
}

export function HoldingsHero({ s, scope, onFix, gain, cost, children }: { s: S; scope: Scope; onFix?: () => void; /** gain et prix payé, si différents du coût (actions de l'employeur) */ gain?: number | null; cost?: number | null; children?: React.ReactNode }) {
  const points = useMemo(() => {
    const first = [...scope.tx].sort((a, b) => String(a.date).localeCompare(String(b.date)))[0]; if (!first) return [];
    const missing = new Set(scope.missing.map((i) => i.key)); const tx = scope.tx.filter((t) => !missing.has(t.instrumentId ?? t.ticker));
    const now = new Date(); const start = new Date(first.date); const n = (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth();
    return Array.from({ length: n + 1 }, (_, k) => {
      const end = monthEnd(start.getFullYear(), start.getMonth() + 1 + k); const at = end > now ? now : end; const v = portfolioAt(tx, s.instruments, s.histories, s.rates, at);
      return { label: `${MONTH_SHORT[at.getMonth()]} ${String(at.getFullYear()).slice(2)}`, assets: v.complete ? Math.round(v.marketValue) : null, debts: Math.round(netContributionsUntil(tx, (c) => rateOf(s.rates, c), at)) };
    }).slice(-61);
  }, [scope, s.instruments, s.histories, s.rates]);
  const g = gain === undefined ? scope.gain : gain; const c = cost === undefined ? scope.cost : cost;
  // Ventes passées : résultat réalisé, lot par lot (null si une valeur d'achat manque)
  const sales = useMemo(() => realizedResults(scope.tx, s.rates, lotMethods(s.instruments)), [scope, s.rates, s.instruments]);
  const realized = sales.every((x) => x.result != null) ? sales.reduce((a, x) => a + x.result!, 0) : null;
  const nameOf = (i: HoldingValue) => s.instruments.find((x) => x.id === i.key)?.name ?? i.key;
  return (
    <Statement label={scope.oldest ? `Valeur au ${formatDate(scope.oldest)}` : "Valeur"} value={scope.tx.length || scope.items.length ? scope.value : null}
      explain={g != null && c != null && scope.items.length > 0 ? <><Signed value={g} />{c > 0 && <span className="tabular-nums"> ({formatPct((g / c) * 100, 1, true)})</span>}</> : undefined}
      aside={[...(scope.items.length ? [{ label: "Investi", value: c }] : []), ...(sales.length ? [{ label: "Gains réalisés", value: realized }] : [])]}
      status={[...(scope.missing.length ? [{ text: `Cours à compléter : ${scope.missing.map(nameOf).join(", ")}`, onClick: onFix }] : []), ...(scope.stale.length ? [{ text: `Cours à mettre à jour : ${scope.stale.map(nameOf).join(", ")}`, onClick: onFix }] : [])]}>
      {points.filter((p) => p.assets != null).length > 1 && <div className="mt-6"><AssetsDebtsChart title="Valeur et argent investi" names={["Valeur", "Investi"]} points={points} height={220} /></div>}
      {children}
    </Statement>
  );
}
