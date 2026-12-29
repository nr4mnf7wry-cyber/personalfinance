// Objectif vu par le plan pluriannuel, puis son verdict : un statut, une phrase, puis les choix possibles (une ligne chacun).
// Logique seulement — les montants sont rendus par <Amount> (masquage) dans components/goals. Chiffres issus du plan
// (lib/fplan/goalOutcomes : financé par année, année d'atteinte, probabilité, statut, écart, options) ; aucun autre calcul.
import type { GoalOption, GoalOutcome } from "@/lib/fplan/goalOutcomes";
import { progressOf } from "@/lib/goals/plan";
import { r2 } from "@/lib/num";

export type GoalStatus = GoalOutcome["status"] | "done";
export type GoalView = {
  status: GoalStatus; pct: number | null; completionYear: number | null; beyondHorizon: boolean; probability: number | null; gap: number | null;
  options: GoalOption[]; firstYear: number | null; /** versement mensuel du plan la 1re année (financé ÷ 12) */ perMonth: number | null;
  fundedByYear: Record<number, number>; valueByYear: Record<number, number | null>; inPlan: boolean;
};

/** Vue d'un objectif d'après le plan. Sans résultat du plan pour cet objectif : statut inconnu (jamais d'estimation à part). */
export function goalView(o: GoalOutcome | null | undefined, input: { target: number | null; current: number | null }, firstYear: number | null): GoalView {
  const pct = progressOf(input.target, input.current);
  const done = input.target != null && input.current != null && input.current >= input.target - 0.5;
  if (!o) return { status: done ? "done" : "unknown", pct, completionYear: null, beyondHorizon: false, probability: null, gap: null, options: [], firstYear, perMonth: null, fundedByYear: {}, valueByYear: {}, inPlan: false };
  const f = firstYear != null ? o.fundedByYear[firstYear] ?? 0 : null;
  return { status: done ? "done" : o.status, pct, completionYear: o.completionYear, beyondHorizon: o.completionBeyondHorizon, probability: o.probability, gap: o.gap,
    options: done ? [] : o.options, firstYear, perMonth: f == null ? null : r2(f / 12), fundedByYear: o.fundedByYear, valueByYear: o.valueByYear, inPlan: true };
}

export type Verdict =
  | { kind: "done" } | { kind: "no_target" } | { kind: "no_current" } | { kind: "no_plan" }
  | { kind: "on_track"; year: number | null; perMonth: number | null; beyond: boolean }
  | { kind: "late"; tone: "warning" | "negative"; deadlineYear: number | null; passed: boolean; year: number | null; perMonth: number | null; beyond: boolean; choices: GoalOption[] }
  | { kind: "incomplete"; year: number | null; perMonth: number | null };

export function goalVerdict(v: GoalView, input: { target: number | null; current: number | null; targetDate: Date | null }, today = new Date()): Verdict {
  if (v.status === "done") return { kind: "done" };
  if (input.target == null) return { kind: "no_target" };
  if (input.current == null) return { kind: "no_current" };
  if (!v.inPlan) return { kind: "no_plan" };
  const perMonth = v.perMonth != null && v.perMonth > 0 ? v.perMonth : null;
  if (v.status === "on_track") return { kind: "on_track", year: v.completionYear, perMonth, beyond: v.beyondHorizon };
  if (v.status === "at_risk" || v.status === "not_feasible") {
    const deadlineYear = input.targetDate ? input.targetDate.getFullYear() : null;
    return { kind: "late", tone: v.status === "at_risk" ? "warning" : "negative", deadlineYear, passed: !!input.targetDate && input.targetDate < new Date(today.getFullYear(), today.getMonth(), 1),
      year: v.completionYear, perMonth, beyond: v.beyondHorizon, choices: v.options };
  }
  return { kind: "incomplete", year: v.completionYear, perMonth };
}

/** Jalons 25/50/75/100 % : mois atteint (historique des montants mis de côté), sinon 1re année où la valeur prévue par le
 *  plan en fin d'année atteint le jalon. */
export function goalMilestones(v: GoalView, input: { target: number | null; current: number | null }, contributions: { year: number; month: number; amount: number }[] = []) {
  return [0.25, 0.5, 0.75, 1].map((p) => {
    if (input.target == null || input.current == null) return { pct: p, reached: null as Date | null, year: null as number | null };
    const goal = input.target * p;
    let reached: Date | null = null;
    if (input.current >= goal && contributions.length) {
      let acc = input.current - contributions.reduce((a, c) => a + c.amount, 0);
      for (const c of [...contributions].sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month))) { acc += c.amount; if (acc >= goal) { reached = new Date(c.year, c.month - 1, 1); break; } }
    }
    const year = input.current >= goal ? null : Number(Object.entries(v.valueByYear).sort(([a], [b]) => +a - +b).find(([, x]) => x != null && x >= goal - 0.5)?.[0] ?? NaN);
    return { pct: p, reached, year: year != null && Number.isFinite(year) ? year : null };
  });
}
