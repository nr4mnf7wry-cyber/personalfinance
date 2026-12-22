// Flux du mois — définitions UNIQUES (documentées dans docs/flux-objectifs.md).
//   Revenus nets          = somme des lignes « revenus » saisies du mois (null si rien n'est saisi)
//   − Charges fixes       = saisies du mois ; à défaut, montant que vous avez confirmé ; à défaut, prévision des Récurrents (à confirmer)
//   = Disponible
//   − Dépenses variables  = somme des lignes « variables » saisies à ce jour
//   − Épargne saisie      = lignes « épargne » du mois (investissements, épargne-pension…)
//   − Versements prévus   = versements mensuels prévus des objectifs actifs financés par le reste libre ou un compte
//                           (ceux financés par « investissements » / « épargne-pension » passent déjà par l'épargne saisie)
//   = Reste libre
// Aucune valeur manquante n'est remplacée par zéro : chaque terme inconnu rend le résultat inconnu (null).
import { detectRecurring } from "@/lib/budget/budget";
import type { Entry } from "@/lib/finance/aggregate";

export type FixedSource = "saisie" | "confirme" | "recurrents" | "inconnu";
export type FlowGoal = { id: string; name: string; monthlyPlanned: number | null; fundingSource: string | null; status: string; archived?: boolean };
export type MonthFlowRow = { year: number; month: number; fixedConfirmed: number | null; distributedAt?: string | Date | null };

export type MonthFlow = {
  year: number; month: number;
  netIncome: number | null;
  fixed: number | null; fixedSource: FixedSource; fixedExpected: number | null; fixedItems: { name: string; amount: number }[];
  disponible: number | null;
  variables: number; epargne: number;
  allocations: number; allocationLines: { goalId: string; name: string; amount: number }[];
  resteLibre: number | null;
  complete: boolean;     // mois terminé (passé) — la répartition du reste libre est alors proposée
  distributed: boolean;
};

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const r2 = (x: number) => Math.round(x * 100) / 100;
export const INVESTED_SOURCES = new Set(["investissements", "epargne-pension"]);

export function plannedAllocations(goals: FlowGoal[]) {
  return goals.filter((g) => !g.archived && g.status !== "closed" && (g.monthlyPlanned ?? 0) > 0 && !INVESTED_SOURCES.has(g.fundingSource ?? ""))
    .map((g) => ({ goalId: g.id, name: g.name, amount: g.monthlyPlanned! }));
}

/** Charges fixes attendues d'après les Récurrents (montant habituel des charges fixes encore actives). */
export function expectedFixed(entries: Entry[], year: number, month: number) {
  const prev = month === 1 ? { y: year - 1, m: 12 } : { y: year, m: month - 1 };
  const items = detectRecurring(entries, prev.y, prev.m).filter((r) => r.group === "fixes").map((r) => ({ name: r.name, amount: r2(r.typical) }));
  return { total: items.length ? r2(sum(items.map((i) => i.amount))) : null, items };
}

export function computeMonthFlow(entries: Entry[], year: number, month: number, opts: { row?: MonthFlowRow | null; goals?: FlowGoal[]; today?: Date } = {}): MonthFlow {
  const today = opts.today ?? new Date();
  const mine = entries.filter((e) => e.year === year && e.month === month);
  const of = (g: string) => mine.filter((e) => e.group === g);
  const rev = of("revenus"), fix = of("fixes");
  const netIncome = rev.length ? r2(sum(rev.map((e) => e.amount))) : null;
  const exp = expectedFixed(entries, year, month);
  let fixed: number | null, fixedSource: FixedSource;
  if (fix.length) { fixed = r2(sum(fix.map((e) => e.amount))); fixedSource = "saisie"; }
  else if (opts.row?.fixedConfirmed != null) { fixed = opts.row.fixedConfirmed; fixedSource = "confirme"; }
  else if (exp.total != null) { fixed = exp.total; fixedSource = "recurrents"; }
  else { fixed = null; fixedSource = "inconnu"; }
  const variables = r2(sum(of("variables").map((e) => e.amount)));
  const epargne = r2(sum(of("epargne").map((e) => e.amount)));
  const allocationLines = plannedAllocations(opts.goals ?? []);
  const allocations = r2(sum(allocationLines.map((a) => a.amount)));
  const disponible = netIncome != null && fixed != null ? r2(netIncome - fixed) : null;
  const resteLibre = disponible != null ? r2(disponible - variables - epargne - allocations) : null;
  const complete = year * 12 + month < today.getFullYear() * 12 + today.getMonth() + 1;
  return { year, month, netIncome, fixed, fixedSource, fixedExpected: exp.total, fixedItems: exp.items, disponible, variables, epargne,
    allocations, allocationLines, resteLibre, complete, distributed: !!opts.row?.distributedAt };
}

/** Capacité mensuelle avant objectifs (Disponible − variables − épargne saisie), moyenne des derniers mois complets
 *  ayant revenus ET charges fixes saisis. null si moins de `min` mois : pas assez d'historique pour juger. */
export function averageCapacity(entries: Entry[], year: number, month: number, n = 6, min = 3) {
  const vals: { year: number; month: number; value: number }[] = [];
  for (let k = 1; k <= 24 && vals.length < n; k++) {
    const i = year * 12 + (month - 1) - k; const y = Math.floor(i / 12), m = (i % 12) + 1;
    const mine = entries.filter((e) => e.year === y && e.month === m);
    if (!mine.some((e) => e.group === "revenus") || !mine.some((e) => e.group === "fixes")) continue;
    const g = (x: string) => sum(mine.filter((e) => e.group === x).map((e) => e.amount));
    vals.push({ year: y, month: m, value: g("revenus") - g("fixes") - g("variables") - g("epargne") });
  }
  if (vals.length < min) return { value: null, months: vals.length };
  return { value: r2(sum(vals.map((v) => v.value)) / vals.length), months: vals.length };
}

/** Limites indicatives : uniquement les catégories variables où vous les avez activées. */
export function softLimitStatus(entries: Entry[], cats: { name: string; group: string; softLimit: number | null; softLimitOn: boolean }[], year: number, month: number) {
  return cats.filter((c) => c.group === "variables" && c.softLimitOn && c.softLimit != null && c.softLimit > 0).map((c) => {
    const spent = r2(sum(entries.filter((e) => e.year === year && e.month === month && e.group === "variables" && e.category === c.name).map((e) => e.amount)));
    const pct = spent / c.softLimit!;
    return { name: c.name, limit: c.softLimit!, spent, pct, level: pct > 1 ? "over" as const : pct >= 0.85 ? "near" as const : "ok" as const };
  });
}

/** Catégories qui ressemblent à un projet (mariage, voyage, travaux…) et ne sont liées à aucun projet : suggestion à confirmer. */
const PROJECT_LIKE = /mariage|wedding|huwelijk|trouw|voyage|vacances|reis|travaux|renovation|rénovation|verbouwing|naissance|bébé|déménagement|verhuis/i;
export function suggestedProjects(cats: { name: string; group: string }[], goals: { name: string; linkedCategory?: string | null }[], dismissed: string[] = []) {
  const linked = new Set(goals.flatMap((g) => [g.linkedCategory ?? "", g.name].map((x) => x.toLowerCase())));
  return cats.filter((c) => c.group !== "revenus" && PROJECT_LIKE.test(c.name) && !linked.has(c.name.toLowerCase()) && !dismissed.includes(c.name)).map((c) => c.name);
}
