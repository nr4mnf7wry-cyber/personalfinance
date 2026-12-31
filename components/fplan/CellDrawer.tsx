"use client";
// Tiroir d'une cellule : calcul pas à pas (étapes, mois utilisés, drapeaux), saisie du plan (référence au-dessus du champ,
// « +3% », « ×1,02 », « =ref », « =n-1 »), note facultative, et choix de la ligne (méthode d'atterrissage, répartition).
// Bas d'écran sur mobile (Drawer).
import { useEffect, useState } from "react";
import { Badge, badgesOf, METHOD_LABEL, monthLabel, Money, PHASING_LABEL } from "@/components/fplan/parts";
import Button from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import { fieldBase, inputClass } from "@/components/ui/Field";
import { MONTH_SHORT } from "@/lib/budget/categories";
import type { LineResult, PlanResult } from "@/lib/fplan/computePlan";
import { FLAG_LABEL, flagCode } from "@/lib/fplan/explain";
import type { Explain, LandingMethod, PhasingRule } from "@/lib/fplan/types";
import { PARTNER_LINE } from "@/lib/plan/buildPlanInput";
import { cellRef, delta, isBaseCol, type Col } from "@/lib/plan/grid";

export type DrawerTarget = { key: string; col: Col };
const SCHEDULED = new Set(["fixed_cost", "salary", "project", "tax"]);

export function explainFor(r: LineResult, col: Col, N: number): Explain {
  switch (col.key) {
    case "n1": return { steps: [{ label: `Réel ${N - 1} (12 mois)`, value: r.actualN1.value }], monthsUsed: [], flags: r.actualN1.incomplete ? ["incomplete"] : [] };
    case "ytd": case "landing": return r.landing.explain;
    case "ref": return r.reference.explain;
    case "dRef": case "dLand": {
      const plan = r.years[N + 1]?.value ?? null; const base = col.key === "dRef" ? r.reference.value : r.landing.landing;
      return { steps: [{ label: `Plan ${N + 1}`, value: plan }, { label: col.key === "dRef" ? `− Référence ${N + 1}` : `− Atterrissage ${N}`, value: base }, { label: "Écart", value: delta(plan, base).abs }], monthsUsed: [], flags: [] };
    }
    default: return col.year != null ? r.years[col.year]?.explain ?? { steps: [], monthsUsed: [], flags: [] } : { steps: [], monthsUsed: [], flags: [] };
  }
}

/** Salaire planifié partagé par le ménage : montants de SON plan (hypothèse ciblée sur la ligne) — libellés adaptés. */
const partnerLabels = (key: string, e: Explain): Explain => (key !== PARTNER_LINE ? e : { ...e, steps: e.steps.map((s) => ({ ...s, label: s.label.replace("Revenus de placements", "Plan partagé") })) });

export function ExplainView({ e }: { e: Explain }) {
  const flags = Array.from(new Set(e.flags.map(flagCode))).filter((f) => FLAG_LABEL[f]);
  return (
    <div className="space-y-3">
      <ol className="divide-y divide-line border-y border-line">
        {e.steps.map((s, i) => (
          <li key={i} className="flex items-baseline justify-between gap-4 py-1.5 text-small">
            <span className="text-gray-700">{s.label}</span><Money value={s.value} className="font-medium text-ink" />
          </li>
        ))}
        {!e.steps.length && <li className="py-1.5 text-small text-muted">Aucun calcul</li>}
      </ol>
      {e.monthsUsed.length > 0 && <p className="text-caption text-muted">Mois utilisés : {e.monthsUsed.map(monthLabel).join(", ")}</p>}
      {flags.length > 0 && <ul className="flex flex-wrap gap-1.5">{flags.map((f) => <li key={f} className="text-caption rounded px-1.5 py-0.5 bg-warning-soft text-warning">{FLAG_LABEL[f]}</li>)}</ul>}
    </div>
  );
}

export default function CellDrawer({ result, target, readOnly, onClose, onInput, onNote, onMethod, onPhasing }: {
  result: PlanResult; target: DrawerTarget | null; readOnly: boolean; onClose: () => void;
  onInput: (key: string, year: number, text: string) => string | null; onNote: (key: string, year: number, note: string) => void;
  onMethod: (key: string, m: LandingMethod) => void; onPhasing: (key: string, p: PhasingRule) => void;
}) {
  const r = target ? result.lines[target.key] : null;
  const [text, setText] = useState(""); const [err, setErr] = useState<string | null>(null); const [note, setNote] = useState("");
  const year = target?.col.year ?? null; const cell = r && year != null ? r.years[year] : null;
  useEffect(() => { setText(""); setErr(null); setNote(cell?.note ?? ""); }, [target?.key, target?.col.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!target || !r) return null;
  const N = result.baseYear;
  const editable = !readOnly && target.col.editable && !r.isAggregate && year != null;
  // Année en cours : le calcul d'après les saisies, qu'un montant écrit à la main peut remplacer
  const base = isBaseCol(target.col), changed = base ? !!r.landing.manual : !!cell?.overridden, value = base ? r.landing.landing : cell?.value ?? null;
  const apply = (t: string) => { const e = onInput(r.line.key, year!, t); setErr(e); if (!e) setText(""); };
  return (
    <Drawer open title={r.line.label} onClose={onClose}
      footer={editable ? <>
        {changed && <Button variant="ghost" onClick={() => apply("")}>{base ? "Revenir aux saisies" : "Revenir à la référence"}</Button>}
        <Button variant="primary" disabled={!text.trim()} onClick={() => apply(text)}>Appliquer</Button>
      </> : undefined}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-small text-muted mr-1">{target.col.label}</span>
          {badgesOf(r, base ? null : year).map((b) => <Badge key={b} kind={b} />)}
        </div>
        {editable && (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-small"><span className="text-muted">{base ? "D'après vos saisies" : `Référence ${year}`}</span><Money value={cellRef(r, target.col)} className="font-medium" /></div>
            <div className="flex items-baseline justify-between text-small"><span className="text-muted">{base ? `Réel ${year}` : `Plan ${year}`}</span><Money value={r.isNew && !changed ? null : value} className="text-h3 text-ink" /></div>
            <label className="block">
              <span className="sr-only">Nouveau montant</span>
              <input inputMode="decimal" autoComplete="off" data-money-input className={inputClass} placeholder={base ? "Écrire le montant de l'année" : "1 250 · +3% · ×1,02 · =n-1"} value={text}
                onChange={(e) => { setText(e.target.value); setErr(null); }} onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) { e.preventDefault(); apply(text); } }}
                aria-invalid={!!err} aria-describedby={err ? "cell-err" : undefined} />
            </label>
            {err && <p id="cell-err" role="alert" className="text-caption text-negative">{err}</p>}
            {!base && cell?.overridden && (
              <label className="block">
                <span className="text-caption text-muted">Note</span>
                <input className={inputClass} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => onNote(r.line.key, year!, note)} />
              </label>
            )}
          </div>
        )}
        <section aria-label="Calcul"><h3 className="text-small font-semibold text-ink mb-2">Calcul</h3><ExplainView e={partnerLabels(r.line.key, explainFor(r, target.col, N))} /></section>
        {!readOnly && !r.isAggregate && <LineSettings r={r} onMethod={onMethod} onPhasing={onPhasing} />}
      </div>
    </Drawer>
  );
}

function LineSettings({ r, onMethod, onPhasing }: { r: LineResult; onMethod: (k: string, m: LandingMethod) => void; onPhasing: (k: string, p: PhasingRule) => void }) {
  const scheduled = SCHEDULED.has(r.line.source.kind);
  const methods = (Object.keys(METHOD_LABEL) as LandingMethod[]).filter((m) => m !== "schedule" || scheduled);
  const kinds = (Object.keys(PHASING_LABEL) as PhasingRule["kind"][]).filter((k) => k !== "schedule" || r.line.source.kind === "fixed_cost" || r.line.source.kind === "project");
  const ph = r.line.phasing; const sel = `${fieldBase} px-2 py-1.5 text-small`;
  return (
    <section aria-label="Ligne" className="space-y-3 border-t border-line pt-4">
      <label className="flex items-center justify-between gap-3 text-small"><span className="text-ink">Atterrissage</span>
        <select className={sel} value={r.method} onChange={(e) => onMethod(r.line.key, e.target.value as LandingMethod)}>{methods.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select></label>
      <label className="flex items-center justify-between gap-3 text-small"><span className="text-ink">Répartition mensuelle</span>
        <select className={sel} value={ph.kind} onChange={(e) => { const k = e.target.value as PhasingRule["kind"]; onPhasing(r.line.key, k === "months" ? { kind: "months", months: [1] } : { kind: k } as PhasingRule); }}>
          {kinds.map((k) => <option key={k} value={k}>{PHASING_LABEL[k]}</option>)}</select></label>
      {ph.kind === "months" && (
        <fieldset className="grid grid-cols-6 gap-1">
          <legend className="sr-only">Mois</legend>
          {MONTH_SHORT.map((m, i) => { const on = ph.months.includes(i + 1); return (
            <label key={m} className={`text-caption text-center rounded-md border px-1 py-1 cursor-pointer ${on ? "border-ink bg-ink text-surface" : "border-line text-muted"}`}>
              <input type="checkbox" className="sr-only" checked={on} onChange={() => { const next = on ? ph.months.filter((x) => x !== i + 1) : [...ph.months, i + 1].sort((a, b) => a - b); if (next.length) onPhasing(r.line.key, { kind: "months", months: next }); }} />{m}
            </label>); })}
        </fieldset>
      )}
    </section>
  );
}
