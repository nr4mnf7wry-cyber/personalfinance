"use client";
// Répartition : frais courants des fonds (TER) par an et leur coût sur la durée.
import { useState } from "react";
import Amount from "@/components/ui/Amount";
import { inputClass } from "@/components/ui/Field";
import Facts from "@/components/ui/Facts";
import { annualFundCosts, feeDrag } from "@/lib/finance/costs";
import type { HoldingValue } from "@/lib/finance/valuation";
import { num } from "@/lib/format";

function F({ t, children }: { t: string; children: React.ReactNode }) {
  return <label className="block"><span className="text-xs text-muted">{t}</span><span className="block mt-1">{children}</span></label>;
}

export default function FundCosts({ snapshot: s, items }: { snapshot: any; items: HoldingValue[] }) {
  const [p, setP] = useState({ years: 20, monthly: 200, ret: 6 });
  const instOf = (id: string) => s.instruments.find((i: any) => i.id === id);
  const c = annualFundCosts(items.map((i) => ({ key: i.key, valueEur: i.valueEur, ter: instOf(i.key)?.ter })));
  if (c.weightedTerPct == null) return null;
  const drag = feeDrag({ initial: items.reduce((x, i) => x + (i.valueEur ?? 0), 0), monthly: p.monthly, years: p.years, grossReturnPct: p.ret, terPct: c.weightedTerPct });
  return (
    <section aria-label="Frais des fonds" className="space-y-4">
      <Facts title="Frais des fonds" items={[{ label: "Par an", value: <Amount value={c.totalEur} digits={0} />, sub: `${num(c.weightedTerPct, 2)} %` }, { label: `Sur ${p.years} ans`, value: <Amount value={drag.cost} digits={0} /> },
        c.missingTer.length > 0 && { label: "TER à compléter", value: c.missingTer.length, sub: c.missingTer.map((k) => instOf(k)?.name ?? k).join(", ") }]} />
      <div className="grid grid-cols-3 gap-3 max-w-md">
        <F t="Années"><input type="number" min="1" max="50" className={inputClass} value={p.years} onChange={(e) => setP({ ...p, years: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })} /></F>
        <F t="Versement par mois"><input type="number" min="0" className={inputClass} value={p.monthly} onChange={(e) => setP({ ...p, monthly: Math.max(0, Number(e.target.value) || 0) })} /></F>
        <F t="Rendement brut (%)"><input type="number" step="0.5" className={inputClass} value={p.ret} onChange={(e) => setP({ ...p, ret: Number(e.target.value) || 0 })} /></F>
      </div>
    </section>
  );
}
