// Verdict d'un objectif : un statut, une phrase, puis les choix possibles (une ligne chacun). Logique seulement —
// les montants sont rendus par <Amount> (masquage) dans components/goals/GoalDetail.tsx. Valeurs issues de lib/goals/plan.ts.
import type { Plan } from "@/lib/goals/plan";

export type Choice = { kind: "increase" | "delay" | "reduce"; value: number };
export type Verdict =
  | { kind: "done" } | { kind: "no_target" } | { kind: "no_current" }
  | { kind: "on_track"; eta: Date | null; monthly: number | null }
  | { kind: "late"; tone: "warning" | "negative"; deadline: Date | null; passed: boolean; eta: Date | null; monthly: number | null; choices: Choice[] }
  | { kind: "incomplete"; eta: Date | null; monthly: number | null };

export function goalVerdict(plan: Plan, input: { target: number | null; current: number | null; targetDate: Date | null }, monthly: number | null): Verdict {
  const m = monthly != null && monthly > 0 ? monthly : null;
  if (plan.feasibility === "done") return { kind: "done" };
  if (input.target == null) return { kind: "no_target" };
  if (input.current == null) return { kind: "no_current" };
  if (plan.feasibility === "on_track") return { kind: "on_track", eta: plan.completion, monthly: m };
  if (plan.feasibility === "at_risk" || plan.feasibility === "not_feasible")
    return { kind: "late", tone: plan.feasibility === "at_risk" ? "warning" : "negative", deadline: input.targetDate, passed: !!input.targetDate && plan.monthsLeft === 0,
      eta: plan.completion, monthly: m, choices: plan.options.map((o) => ({ kind: o.kind, value: o.value })) };
  return { kind: "incomplete", eta: plan.completion, monthly: m };
}
