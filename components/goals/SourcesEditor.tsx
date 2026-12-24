"use client";
// Choix des sources d'un objectif (compte, placement, épargne-pension, épargne totale) ; parts en % si la répartition est « parts fixes ».
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { fieldBase } from "@/components/ui/Field";
import type { GoalSource, SourceKind } from "@/lib/goals/sources";
import type { GoalsData } from "@/lib/hooks/useGoalsData";

const field = `${fieldBase} px-2 py-1.5`;
export default function SourcesEditor({ value, onChange, d }: { value: GoalSource[]; onChange: (v: GoalSource[]) => void; d: GoalsData }) {
  const opts = Array.from(d.sourceValues.values());
  const fixed = d.assumptions.allocationMode === "fixed";
  const set = (i: number, x: Partial<GoalSource>) => onChange(value.map((s, k) => (k === i ? { ...s, ...x } : s)));
  return (
    <fieldset className="space-y-2">
      <legend className="text-small text-muted">Sources du montant actuel (calculé automatiquement)</legend>
      {value.length === 0 && <p className="text-caption text-muted">Aucune source : le montant suit la règle de son type (versements pour un projet, solde pour une réserve…).</p>}
      {value.map((s, i) => { const k = `${s.kind}:${s.ref ?? ""}`; const v = d.sourceValues.get(k); return (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <select aria-label="Source" className={`${field} min-w-0 flex-1`} value={k} onChange={(e) => { const [kind, ...r] = e.target.value.split(":"); set(i, { kind: kind as SourceKind, ref: r.join(":") || null }); }}>
            {opts.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
          {fixed && <span className="inline-flex items-center gap-1"><input aria-label="Part en %" inputMode="decimal" className={`${field} w-16 text-right`} value={s.pct ?? ""} onChange={(e) => set(i, { pct: e.target.value === "" ? null : Number(e.target.value.replace(",", ".")) })} /><span className="text-small text-muted">%</span></span>}
          <span className="text-caption text-muted tabular-nums w-24 text-right">{v?.value == null ? "inconnue" : <Amount value={v.value} digits={0} />}</span>
          <Button size="sm" variant="ghost" aria-label="Retirer cette source" onClick={() => onChange(value.filter((_, k2) => k2 !== i))}>×</Button>
        </div>); })}
      <Button size="sm" onClick={() => { const o = opts[0]; if (o) { const [kind, ...r] = o.key.split(":"); onChange([...value, { kind: kind as SourceKind, ref: r.join(":") || null, pct: fixed ? 100 : null }]); } }}>+ Source</Button>
    </fieldset>
  );
}
