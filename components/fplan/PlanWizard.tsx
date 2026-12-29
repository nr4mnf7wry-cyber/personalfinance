"use client";
// Préparation guidée du plan N+1 en 4 étapes (indicateur de progression) : Bilan · Revenus · Charges · Résultat & objectifs.
// Chaque étape ne montre que ses lignes, la référence déjà remplie et modifiable. Fin → enregistrement d'une version active.
// Utilisable à 375 px (lignes empilées).
import clsx from "clsx";
import { useState } from "react";
import { Delta, GoldDot, Money } from "@/components/fplan/parts";
import { GOAL_STATUS, goalMissing } from "@/components/fplan/PlanSummary";
import { CheckList } from "@/components/fplan/VersionBar";
import Button from "@/components/ui/Button";
import Statement from "@/components/ui/Statement";
import { formatNumber, formatPct } from "@/lib/format";
import type { LineResult, PlanResult } from "@/lib/fplan/computePlan";
import type { GoalOption } from "@/lib/fplan/goalOutcomes";
import type { Group, Override } from "@/lib/fplan/types";
import type { InputFlag } from "@/lib/plan/buildPlanInput";
import { GROUP_LABEL, GROUP_ORDER, gridCols, groupValue, type Col } from "@/lib/plan/grid";

const STEPS = ["Bilan", "Revenus", "Charges", "Résultat & objectifs"] as const;
const PILLAR_OPT: Record<string, string> = { essentiel: "Essentiel", plaisir: "Plaisir", culture: "Culture", imprevu: "Imprévu" };

export default function PlanWizard({ result, overrides, flags, readOnlyLines, onInput, onFinish, onClose }: {
  result: PlanResult; overrides: Override[]; flags: InputFlag[]; readOnlyLines: string[];
  onInput: (key: string, year: number, text: string) => string | null; onFinish: () => void; onClose: () => void;
}) {
  const [step, setStep] = useState(0);
  const N = result.baseYear, N1 = result.years[0];
  return (
    <section aria-label={`Préparer le plan ${N1}`} className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-h2 text-ink">Plan {N1}</h2>
        <Button size="sm" variant="ghost" onClick={onClose}>Voir la grille</Button>
      </div>
      <nav aria-label="Étapes">
        <ol className="plan-steps" aria-hidden="true">{STEPS.map((s, i) => <li key={s} className={i < step ? "is-done" : i === step ? "is-current" : ""} />)}</ol>
        <ol className="mt-2 flex justify-between gap-2 text-caption">
          {STEPS.map((s, i) => (
            <li key={s}><button type="button" onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined}
              className={clsx("text-left", i === step ? "text-ink font-medium" : "text-muted hover:text-ink")}><span className="tabular-nums">{i + 1}</span> <span className={i === step ? "" : "hidden sm:inline"}>{s}</span></button></li>
          ))}
        </ol>
      </nav>
      {step === 0 && <Bilan result={result} flags={flags} />}
      {step === 1 && <Rows result={result} groups={["revenus"]} overrides={overrides} readOnlyLines={readOnlyLines} onInput={onInput} />}
      {step === 2 && <Rows result={result} groups={["fixes", "variables", "projets"]} overrides={overrides} readOnlyLines={readOnlyLines} onInput={onInput} />}
      {step === 3 && <Result result={result} />}
      <div className="flex justify-between gap-3 border-t border-line pt-4">
        <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Précédent</Button>
        {step < STEPS.length - 1 ? <Button variant="primary" onClick={() => setStep((s) => s + 1)}>Suivant</Button>
          : <Button variant="primary" onClick={onFinish}>Enregistrer le plan {N1}</Button>}
      </div>
      <p className="sr-only" aria-live="polite">Étape {step + 1} sur {STEPS.length} : {STEPS[step]} — atterrissage {N}</p>
    </section>
  );
}

function Bilan({ result, flags }: { result: PlanResult; flags: InputFlag[] }) {
  const cols = gridCols(result); const n1 = cols.find((c) => c.key === "n1")!, land = cols.find((c) => c.key === "landing")!;
  const rows: (Group | "capacity")[] = [...GROUP_ORDER, "capacity"];
  return (
    <div className="space-y-4">
      <table className="w-full text-small">
        <thead><tr className="text-caption text-muted"><th className="text-left font-normal py-1.5" scope="col" />
          <th scope="col" className="text-right font-normal">{n1.label}</th><th scope="col" className="text-right font-normal">{land.label}</th><th scope="col" className="text-right font-normal">Δ</th></tr></thead>
        <tbody>
          {rows.map((g) => { const a = groupValue(result, g, n1), b = groupValue(result, g, land); return (
            <tr key={g} className={clsx("border-t", g === "capacity" ? "border-ink font-semibold" : "border-line")}>
              <th scope="row" className="text-left font-normal py-2 text-ink">{g === "capacity" ? "Capacité d'épargne" : GROUP_LABEL[g]}</th>
              <td className="text-right tabular-nums"><Money value={a} /></td><td className="text-right tabular-nums"><Money value={b} /></td>
              <td className="text-right"><Delta value={b} base={a} compact /></td>
            </tr>); })}
        </tbody>
      </table>
      {flags.length > 0 && <ul className="flex flex-wrap gap-1.5">{flags.map((f) => <li key={f.code} className="text-caption rounded px-1.5 py-0.5 bg-warning-soft text-warning">{f.label}</li>)}</ul>}
    </div>
  );
}

function Rows({ result, groups, overrides, readOnlyLines, onInput }: { result: PlanResult; groups: Group[]; overrides: Override[]; readOnlyLines: string[]; onInput: (k: string, y: number, t: string) => string | null }) {
  const N1 = result.years[0]; const col: Col = { key: "plan", label: `Plan ${N1}`, year: N1, editable: true };
  const lines = result.order.map((k) => result.lines[k]).filter((r) => r && groups.includes(r.line.group) && !r.line.key.endsWith(":gross"));
  return (
    <div className="space-y-6">
      {groups.map((g) => {
        const ls = lines.filter((r) => r.line.group === g); if (!ls.length) return null;
        const ordered = ls.filter((r) => !r.line.parent).flatMap((r) => [r, ...ls.filter((c) => c.line.parent === r.line.key)]);
        return (
          <section key={g} aria-label={GROUP_LABEL[g]}>
            <div className="flex items-baseline justify-between border-b border-gray-300 pb-2">
              <h3 className="text-small font-semibold text-ink">{GROUP_LABEL[g]}</h3><Money value={groupValue(result, g, col)} className="text-small font-semibold" />
            </div>
            <ul>{ordered.map((r) => <WizardRow key={r.line.key} r={r} N1={N1} ov={overrides.find((o) => o.line === r.line.key && o.year === N1)} readOnly={readOnlyLines.includes(r.line.key)} onInput={onInput} />)}</ul>
          </section>
        );
      })}
    </div>
  );
}

function WizardRow({ r, N1, ov, readOnly, onInput }: { r: LineResult; N1: number; ov?: Override; readOnly: boolean; onInput: (k: string, y: number, t: string) => string | null }) {
  const [text, setText] = useState(""); const [err, setErr] = useState<string | null>(null);
  const cell = r.years[N1]; const value = r.isAggregate ? cell?.value ?? null : ov ? ov.value : cell?.overridden ? cell.ref : cell?.value ?? null;
  const commit = () => { if (!text.trim()) return; const e = onInput(r.line.key, N1, text); setErr(e); if (!e) setText(""); };
  return (
    <li className={clsx("border-b border-line py-2 sm:grid sm:grid-cols-[minmax(0,1fr)_7rem_7rem_9rem] sm:items-center sm:gap-3", r.line.parent && "sm:pl-4")}>
      <p className={clsx("text-small truncate", r.isAggregate ? "font-medium text-ink" : "text-ink")}>{r.line.label}</p>
      <div className="flex items-baseline justify-between gap-3 mt-1 sm:mt-0 sm:contents">
        <p className="text-caption text-muted sm:text-right">Att. {r.landing.year} <Money value={r.landing.landing} /></p>
        <p className="text-caption text-muted sm:text-right">Réf. <Money value={cell?.ref ?? null} /></p>
        {r.isAggregate || readOnly ? <p className="text-small text-right tabular-nums font-medium"><Money value={value} /></p> : (
          <span className="flex items-center gap-1.5 justify-end">
            {ov && <GoldDot />}
            <input aria-label={`${r.line.label} : plan ${N1}`} inputMode="decimal" autoComplete="off" data-money-input value={text}
              placeholder={value == null ? "à compléter" : formatNumber(value, 0)} onChange={(e) => { setText(e.target.value); setErr(null); }}
              onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } if (e.key === "Escape") setText(""); }}
              className={clsx("w-28 text-right tabular-nums text-small border rounded-md px-2 py-1.5 bg-surface", err ? "border-negative" : "border-gray-300")} aria-invalid={!!err} />
          </span>
        )}
      </div>
      {err && <p role="alert" className="text-caption text-negative sm:col-span-4 sm:text-right">{err}</p>}
    </li>
  );
}

function optionText(o: GoalOption, names: Record<string, string>) {
  if (o.kind === "increase") return <>+<Money value={o.perMonth} />/mois dès {o.year}</>;
  if (o.kind === "delay") return <>Reporter à {o.year}</>;
  return <>Réduire {names[o.pillar] ?? o.pillar} de {formatPct(o.pct, 0)}</>;
}
function Result({ result }: { result: PlanResult }) {
  const N1 = result.years[0]; const cap = result.capacity[0]; const a = result.allocation.years[0];
  const names = new Map(result.goalInputs.map((g) => [g.id, g.name]));
  const errors = result.checks.filter((c) => c.level === "error"); const warnings = result.checks.filter((c) => c.level === "warning");
  const alloc: [string, number | null][] = a ? [["Réserve", a.reserve], ["Épargne-pension", a.pension], ["Objectifs", a.goalsTotal], ["Remboursement anticipé", a.prepayment], ["Investissements", a.investments]] : [];
  return (
    <div className="space-y-5">
      <Statement label={`Capacité d'épargne · Plan ${N1}`} value={cap?.capacity ?? null} tone={cap?.capacity != null && cap.capacity < 0 ? "negative" : undefined}
        explain={cap?.pctOfIncome != null ? `${formatPct(cap.pctOfIncome, 1)} des revenus nets` : undefined} />
      {alloc.length > 0 && (
        <dl className="divide-y divide-line border-y border-line">
          {alloc.map(([l, v]) => <div key={l} className="flex justify-between py-1.5 text-small"><dt className="text-gray-700">{l}</dt><dd className="tabular-nums"><Money value={v} /></dd></div>)}
        </dl>
      )}
      {result.goals.length > 0 && (
        <ul className="space-y-2">
          {result.goals.map((g) => (
            <li key={g.id} className="border-b border-line pb-2">
              <div className="flex flex-wrap items-center gap-2 text-small">
                <span className="text-ink">{names.get(g.id)}</span>
                <span className="tabular-nums text-muted">{g.completionYear ?? "—"}</span>
                <span className={clsx("rounded px-1.5 py-0.5 text-caption font-medium", GOAL_STATUS[g.status].cls)}>{GOAL_STATUS[g.status].label}</span>
              </div>
              {g.status === "unknown" && <p className="mt-0.5 text-caption text-muted">{goalMissing(g)}</p>}
              {g.options.length > 0 && <ul className="mt-1 flex flex-wrap gap-x-4 text-caption text-muted">{g.options.map((o, i) => <li key={i}>{optionText(o, PILLAR_OPT)}</li>)}</ul>}
            </li>
          ))}
        </ul>
      )}
      {errors.length > 0 && <CheckList title="Erreurs" items={errors.map((c) => ({ ...c, line: c.line ?? null, year: c.year ?? null }))} />}
      {warnings.length > 0 && <details><summary className="cursor-pointer text-small text-ink">Avertissements · {warnings.length}</summary><CheckList items={warnings.map((c) => ({ ...c, line: c.line ?? null, year: c.year ?? null }))} /></details>}
    </div>
  );
}
