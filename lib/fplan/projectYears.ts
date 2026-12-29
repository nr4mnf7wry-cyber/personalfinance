// Plan pluriannuel — années N+1…N+X (pur, testé : tests/fplan/reference.test.ts).
//  N+1 : référence = reference() ; valeur = modification de l'utilisateur, sinon la référence.
//  N+2… : référence = valeur de l'année précédente (plan, modifié ou non) ramenée hors ponctuels et événements, × hypothèses
//         de l'année, + échéancier, ponctuels et événements de l'année (même moteur que reference : yearReference).
//         Charges fixes (échéancier) : toujours depuis l'échéancier de l'année (fin de contrat), jamais depuis la valeur modifiée.
//  Modification : persiste tant qu'elle n'est pas retirée ; si la référence a changé depuis (baseRefAtOverride ≠ référence
//  actuelle) → refChanged (badge « Référence modifiée »).
//  Ligne de regroupement (parent d'autres lignes) : somme de ses sous-lignes (null si l'une est inconnue) ; pas de modification.
import { flag, newExplain, step } from "@/lib/fplan/explain";
import { roundPlan, yearReference, type ReferenceResult } from "@/lib/fplan/reference";
import type { Driver, Explain, LifeEvent, LineKey, Override, PlanLine, PlanSettings, ScheduleItem } from "@/lib/fplan/types";
import { r2 } from "@/lib/num";

export type PlanCellResult = { year: number; ref: number | null; value: number | null; overridden: boolean; refChanged: boolean; note: string | null; explain: Explain };
export type LineYears = Record<number, PlanCellResult>;

const sameRef = (a: number | null, b: number | null) => (a == null || b == null ? a === b : Math.abs(a - b) < 0.005);

/** Années d'une ligne feuille. `planN1` = résultat de reference() pour N+1. */
export function projectLine(line: PlanLine, planN1: ReferenceResult, drivers: Driver[], events: LifeEvent[], schedule: ScheduleItem[], overrides: Override[],
  settings: Pick<PlanSettings, "horizon" | "roundTo">, opts: { isNewLine?: boolean } = {}): LineYears {
  const out: LineYears = {}; const first = planN1.year; const last = first + Math.max(1, Math.min(10, settings.horizon)) - 1;
  const ovOf = (y: number) => overrides.find((o) => o.line === line.key && o.year === y);
  const ctx = { drivers, events, schedule, asOf: planN1.asOf, isNewLine: opts.isNewLine };
  let base: number | null = null;
  const cell = (y: number, ref: number | null, raw: number | null, underlying: number | null, ex: Explain): PlanCellResult => {
    const ov = ovOf(y);
    const value = ov ? r2(ov.value) : ref;
    // base de l'année suivante : valeur retenue, hors ponctuels et événements de l'année (delta = brut − sous-jacent)
    base = value == null || raw == null || underlying == null ? (value == null ? null : value) : value - (raw - underlying);
    if (ov) step(ex, `Plan ${y} (modifié)`, value);
    return { year: y, ref, value, overridden: !!ov, refChanged: !!ov && !sameRef(ov.baseRefAtOverride, ref), note: ov?.note ?? null, explain: ex };
  };
  for (let y = first; y <= last; y++) {
    if (y === first) { out[y] = cell(y, planN1.value, planN1.raw, planN1.underlying, { steps: [...planN1.explain.steps], monthsUsed: [...planN1.explain.monthsUsed], flags: [...planN1.explain.flags] }); continue; }
    const ex = newExplain();
    step(ex, `Plan ${y - 1}`, out[y - 1].value);
    if (base != null && out[y - 1].value != null && Math.abs(base - out[y - 1].value!) > 0.0049) step(ex, `Hors ponctuels et événements ${y - 1}`, r2(base));
    const r = yearReference(line, y, base, ctx, ex);
    const ref = roundPlan(r.raw, settings.roundTo);
    step(ex, `Référence ${y}`, ref);
    out[y] = cell(y, ref, r.raw, r.underlying, ex);
  }
  return out;
}

/** Années de toutes les lignes (feuilles puis regroupements). */
export function projectYears(lines: PlanLine[], planN1: Record<LineKey, ReferenceResult>, drivers: Driver[], events: LifeEvent[], schedules: Record<LineKey, ScheduleItem[]>,
  overrides: Override[], settings: Pick<PlanSettings, "horizon" | "roundTo">, opts: { newLines?: Set<LineKey> } = {}): Record<LineKey, LineYears> {
  const out: Record<LineKey, LineYears> = {};
  const parents = new Set(lines.map((l) => l.parent).filter((p): p is string => !!p));
  for (const l of lines) if (!parents.has(l.key) && planN1[l.key]) out[l.key] = projectLine(l, planN1[l.key], drivers, events, schedules[l.key] ?? [], overrides, settings, { isNewLine: opts.newLines?.has(l.key) });
  aggregateParents(lines, out, overrides);
  return out;
}

/** Regroupements : somme des sous-lignes (récursif), aucune modification possible. */
export function aggregateParents(lines: PlanLine[], out: Record<LineKey, LineYears>, overrides: Override[]) {
  const children = (k: string) => lines.filter((l) => l.parent === k);
  const done = new Set<string>();
  const agg = (k: string): LineYears | undefined => {
    if (out[k] && (done.has(k) || !children(k).length)) return out[k];
    const kids = children(k).map((c) => agg(c.key)).filter((x): x is LineYears => !!x);
    if (!kids.length) return undefined;
    const ys: LineYears = {};
    for (const y of Object.keys(kids[0]).map(Number)) {
      const sum = (f: (c: PlanCellResult) => number | null) => { let s = 0; for (const kc of kids) { const v = kc[y] ? f(kc[y]) : null; if (v == null) return null; s += v; } return r2(s); };
      const ex = newExplain(); const ref = sum((c) => c.ref), value = sum((c) => c.value);
      step(ex, "Somme des sous-lignes (référence)", ref); step(ex, "Somme des sous-lignes (plan)", value);
      if (overrides.some((o) => o.line === k && o.year === y)) flag(ex, "aggregate_override_ignored");
      ys[y] = { year: y, ref, value, overridden: false, refChanged: kids.some((kc) => kc[y]?.refChanged), note: null, explain: ex };
    }
    out[k] = ys; done.add(k); return ys;
  };
  for (const l of lines) if (children(l.key).length) agg(l.key);
}
