// ARCHIVE — ancien calcul des objectifs à intérêts composés (versement mensuel prévu × rendement propre à l'objectif).
// Retiré de l'interface : le plan pluriannuel est désormais la seule entrée des objectifs (lib/fplan/goalOutcomes).
// Conservé UNIQUEMENT pour la comparaison unique « Nouvelles dates prévues » (lib/goals/legacy/migration.ts) ; aucun autre
// module ne doit l'importer.
//  • Date d'atteinte au rythme prévu : plus petit n tel que actuel·(1+i)^n + V·((1+i)^n − 1)/i ≥ cible (max. 600 mois),
//    i = (1+r)^(1/12) − 1 (objectifs d'investissement), sinon i = 0.
import { formatEur } from "@/lib/format";
import { requiredMonthly, valueAfter, type GoalType } from "@/lib/goals/plan";
import { addMonths, monthsBetween } from "@/lib/month";
import { r2 } from "@/lib/num";

export type Feasibility = "on_track" | "at_risk" | "not_feasible" | "done" | "unknown";
export type LegacyGoalInput = {
  id: string; name: string; type: GoalType; priority: number;
  target: number | null; current: number | null; targetDate: Date | null;
  monthlyPlanned: number | null; expectedReturnPct: number | null;
  contributions?: { year: number; month: number; amount: number }[];
};
type GoalInput = LegacyGoalInput;
export type Plan = {
  remaining: number | null; monthsLeft: number | null; required: number | null; pct: number | null;
  completion: Date | null; feasibility: Feasibility; reasons: string[];
  options: { kind: "increase" | "delay" | "reduce"; label: string; value: number }[];
  milestones: { pct: number; reached: Date | null; projected: Date | null }[];
};

const monthlyRate = (pct: number | null) => (pct && pct !== 0 ? Math.pow(1 + pct / 100, 1 / 12) - 1 : 0);

export function monthsToReach(target: number, current: number, monthly: number, i: number, max = 600) {
  if (current >= target) return 0;
  if (monthly <= 0 && (i <= 0 || current <= 0)) return null;
  for (let n = 1; n <= max; n++) if (valueAfter(current, monthly, n, i) >= target - 0.005) return n;
  return null;
}

export function planGoal(g: GoalInput, capacity: number | null, today = new Date()): Plan {
  const reasons: string[] = []; const now = new Date(today.getFullYear(), today.getMonth(), 1);
  const i = g.type === "wealth" ? monthlyRate(g.expectedReturnPct) : 0;
  if (g.target == null) reasons.push("Cible inconnue");
  if (g.current == null) reasons.push("Montant actuel inconnu");
  const remaining = g.target != null && g.current != null ? r2(Math.max(0, g.target - g.current)) : null;
  const pct = g.target != null && g.current != null && g.target > 0 ? Math.min(1, Math.max(0, g.current / g.target)) : null;
  const monthsLeft = g.targetDate ? Math.max(0, monthsBetween(now, g.targetDate)) : null;
  if (!g.targetDate) reasons.push("Pas de date cible");
  const required = g.target != null && g.current != null && monthsLeft != null
    ? (remaining === 0 ? 0 : monthsLeft === 0 ? null : r2(requiredMonthly(g.target, g.current, monthsLeft, i)!)) : null;
  const rate = g.monthlyPlanned ?? 0;
  const n = g.target != null && g.current != null ? monthsToReach(g.target, g.current, rate, i) : null;
  const completion = n != null ? addMonths(now, n) : null;

  let feasibility: Feasibility = "unknown";
  if (pct === 1) feasibility = "done";
  else if (required != null) {
    if (capacity != null && required > capacity) feasibility = "not_feasible";
    else if (rate + 0.005 >= required) feasibility = "on_track";
    else feasibility = capacity == null && g.monthlyPlanned == null ? "unknown" : "at_risk";
    if (capacity == null) reasons.push("Capacité d'épargne inconnue (moins de 3 mois complets avec soldes, et aucune valeur dans Hypothèses)");
  } else if (monthsLeft === 0 && remaining != null && remaining > 0) feasibility = "not_feasible";

  const options: Plan["options"] = [];
  if (feasibility === "at_risk" || feasibility === "not_feasible") {
    if (required != null && required > rate) options.push({ kind: "increase", label: `+${formatEur(Math.ceil(required - rate), 0)}/mois`, value: Math.ceil(required - rate) });
    if (n != null && monthsLeft != null && n > monthsLeft) options.push({ kind: "delay", label: `ou décaler de ${n - monthsLeft} mois`, value: n - monthsLeft });
    if (g.target != null && g.current != null && monthsLeft != null) {
      const reachable = valueAfter(g.current, rate, monthsLeft, i); const cut = Math.ceil(g.target - reachable);
      if (cut > 0 && cut < g.target) options.push({ kind: "reduce", label: `ou réduire la cible de ${formatEur(cut, 0)}`, value: cut });
    }
  }

  // Jalons 25/50/75/100 % : date atteinte (historique des versements) ou date projetée au rythme actuel
  const milestones = [0.25, 0.5, 0.75, 1].map((p) => {
    if (g.target == null || g.current == null) return { pct: p, reached: null, projected: null };
    const goal = g.target * p;
    let reached: Date | null = null;
    if (g.current >= goal && g.contributions?.length) {
      let acc = g.current - g.contributions.reduce((a, c) => a + c.amount, 0);
      for (const c of [...g.contributions].sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month))) { acc += c.amount; if (acc >= goal) { reached = new Date(c.year, c.month - 1, 1); break; } }
    }
    const k = g.current >= goal ? null : monthsToReach(goal, g.current, rate, i);
    return { pct: p, reached, projected: k != null ? addMonths(now, k) : null };
  });
  return { remaining, monthsLeft, required, pct, completion, feasibility, reasons, options, milestones };
}
