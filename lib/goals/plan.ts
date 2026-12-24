// Moteur d'objectifs — pur, testé (tests/goals.test.ts). Méthodes documentées dans docs/flux-objectifs.md.
//  • Versement requis : (cible − actuel) / mois restants ; avec rendement r (objectifs d'investissement) :
//    versement tel que actuel·(1+i)^n + V·((1+i)^n − 1)/i = cible, i = (1+r)^(1/12) − 1.
//  • Date d'atteinte au rythme actuel : plus petit n tel que la valeur projetée ≥ cible (max. 600 mois).
//  • Faisabilité : comparée à la capacité mensuelle moyenne (Disponible − variables − épargne, 3 à 6 derniers mois).
import { formatEur } from "@/lib/format";
// Toute donnée manquante (cible, actuel, date, capacité) rend la grandeur concernée inconnue : jamais de zéro par défaut.
export type GoalType = "project" | "reserve" | "wealth" | "debt";
export type Feasibility = "on_track" | "at_risk" | "not_feasible" | "done" | "unknown";

export type GoalInput = {
  id: string; name: string; type: GoalType; priority: number;
  target: number | null; current: number | null; targetDate: Date | null;
  monthlyPlanned: number | null; expectedReturnPct: number | null;
  contributions?: { year: number; month: number; amount: number }[];
};
export type Plan = {
  remaining: number | null; monthsLeft: number | null; required: number | null; pct: number | null;
  completion: Date | null; feasibility: Feasibility; reasons: string[];
  options: { kind: "increase" | "delay" | "reduce"; label: string; value: number }[];
  milestones: { pct: number; reached: Date | null; projected: Date | null }[];
};

const r2 = (x: number) => Math.round(x * 100) / 100;
export const monthsBetween = (from: Date, to: Date) => (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const monthlyRate = (pct: number | null) => (pct && pct !== 0 ? Math.pow(1 + pct / 100, 1 / 12) - 1 : 0);

export function valueAfter(current: number, monthly: number, n: number, i: number) {
  if (i === 0) return current + monthly * n;
  const g = Math.pow(1 + i, n); return current * g + monthly * (g - 1) / i;
}
export function requiredMonthly(target: number, current: number, n: number, i: number) {
  if (n <= 0) return null;
  if (i === 0) return Math.max(0, (target - current) / n);
  const g = Math.pow(1 + i, n); return Math.max(0, (target - current * g) * i / (g - 1));
}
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
    if (capacity == null) reasons.push("Capacité mensuelle inconnue (moins de 3 mois complets saisis)");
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

/** Répartition d'une capacité entre objectifs : « priorité » (cascade : le plus prioritaire reçoit d'abord son versement requis)
 *  ou « fixe » (les versements prévus tels quels). Signale le dépassement de la capacité. */
export function allocate(goals: { id: string; priority: number; required: number | null; monthlyPlanned: number | null }[], capacity: number | null, mode: "priority" | "fixed") {
  const sorted = [...goals].sort((a, b) => a.priority - b.priority);
  let left = capacity ?? 0; const out: { id: string; amount: number; shortfall: number }[] = [];
  for (const g of sorted) {
    const want = mode === "fixed" ? (g.monthlyPlanned ?? 0) : (g.required ?? g.monthlyPlanned ?? 0);
    const amount = mode === "fixed" ? want : Math.max(0, Math.min(want, left));
    left -= amount; out.push({ id: g.id, amount: r2(amount), shortfall: r2(Math.max(0, want - amount)) });
  }
  const total = r2(out.reduce((a, b) => a + b.amount, 0));
  return { lines: out, total, capacity, exceeds: capacity != null && total > capacity + 0.005, unused: capacity != null ? r2(Math.max(0, capacity - total)) : null };
}

/** Effet d'accélérer un objectif : nouvelle date d'atteinte si le versement passe à `monthly`. */
export function accelerate(g: GoalInput, monthly: number, today = new Date()) {
  if (g.target == null || g.current == null) return null;
  const n = monthsToReach(g.target, g.current, monthly, g.type === "wealth" ? monthlyRate(g.expectedReturnPct) : 0);
  return n != null ? addMonths(new Date(today.getFullYear(), today.getMonth(), 1), n) : null;
}

/** Cible calculée : réserve = N mois de charges fixes moyennes ; dette = solde restant. */
export function calculatedTarget(type: GoalType, opts: { reserveMonths?: number | null; avgFixed?: number | null; debtRemaining?: number | null }) {
  if (type === "reserve") return opts.reserveMonths != null && opts.avgFixed != null ? r2(opts.reserveMonths * opts.avgFixed) : null;
  if (type === "debt") return opts.debtRemaining ?? null;
  return null;
}

/** Suivi d'un projet : mis de côté vs cible, dépensé vs budget par ligne. */
export function projectTracking(p: { target: number | null; contributions: { amount: number }[]; lines: { id: string; name: string; budget: number | null }[];
  spending: { amount: number; lineId?: string | null }[] }) {
  const setAside = r2(p.contributions.reduce((a, c) => a + c.amount, 0));
  const spent = r2(p.spending.reduce((a, s) => a + s.amount, 0));
  const lines = p.lines.map((l) => { const s = r2(p.spending.filter((x) => x.lineId === l.id).reduce((a, x) => a + x.amount, 0)); return { ...l, spent: s, left: l.budget != null ? r2(l.budget - s) : null }; });
  const unassigned = r2(p.spending.filter((x) => !x.lineId || !p.lines.some((l) => l.id === x.lineId)).reduce((a, x) => a + x.amount, 0));
  const budgetTotal = p.lines.some((l) => l.budget != null) ? r2(p.lines.reduce((a, l) => a + (l.budget ?? 0), 0)) : null;
  return { setAside, spent, available: r2(setAside - spent), remainingToSave: p.target != null ? r2(Math.max(0, p.target - setAside)) : null, lines, unassigned, budgetTotal,
    overBudget: budgetTotal != null && spent > budgetTotal };
}

/** Contrôle d'ensemble : versements requis de tous les objectifs vs capacité d'épargne (Hypothèses), avec options chiffrées.
 *  Options : augmenter la capacité ; ou, pour les objectifs les moins prioritaires sans financement complet en cascade,
 *  décaler la date (au versement réellement disponible) ou réduire la cible (ce que ce versement atteint à la date prévue). */
export function feasibilityCheck(goals: { id: string; name: string; priority: number; input: GoalInput; plan: Plan }[], capacity: number | null, today = new Date()) {
  const live = goals.filter((g) => g.plan.feasibility !== "done" && g.plan.required != null && g.plan.required > 0);
  const unknown = goals.filter((g) => g.plan.feasibility !== "done" && g.plan.required == null).map((g) => g.name);
  const required = r2(live.reduce((a, g) => a + (g.plan.required ?? 0), 0));
  if (capacity == null) return { required, capacity, gap: null, ok: null as boolean | null, options: [] as { kind: "capacity" | "delay" | "reduce"; goalId?: string; label: string; value: number }[], unknown };
  const gap = r2(required - capacity);
  const options: { kind: "capacity" | "delay" | "reduce"; goalId?: string; label: string; value: number }[] = [];
  if (gap > 0.005) {
    options.push({ kind: "capacity", label: `Épargner ${formatEur(Math.ceil(gap), 0)} de plus par mois`, value: Math.ceil(gap) });
    const a = allocate(live.map((g) => ({ id: g.id, priority: g.priority, required: g.plan.required, monthlyPlanned: null })), capacity, "priority");
    const now = new Date(today.getFullYear(), today.getMonth(), 1);
    for (const l of [...a.lines].reverse()) {
      if (l.shortfall <= 0.005) continue;
      const g = live.find((x) => x.id === l.id)!; const i = g.input.type === "wealth" ? monthlyRate(g.input.expectedReturnPct) : 0;
      if (g.input.target == null || g.input.current == null || g.plan.monthsLeft == null) continue;
      const n = monthsToReach(g.input.target, g.input.current, l.amount, i);
      if (n != null && n > g.plan.monthsLeft) options.push({ kind: "delay", goalId: g.id, label: `ou décaler « ${g.name} » de ${n - g.plan.monthsLeft} mois (${addMonths(now, n).toLocaleDateString("fr-BE", { month: "short", year: "numeric" })})`, value: n - g.plan.monthsLeft });
      const reach = valueAfter(g.input.current, l.amount, g.plan.monthsLeft, i); const cut = Math.ceil(g.input.target - reach);
      if (cut > 0 && cut < g.input.target) options.push({ kind: "reduce", goalId: g.id, label: `ou réduire la cible de « ${g.name} » de ${formatEur(cut, 0)}`, value: cut });
    }
  }
  return { required, capacity, gap, ok: gap <= 0.005, options, unknown };
}
