// Calendrier du mois — calcul UNIQUE partagé par Saisie et Flux (mêmes chiffres partout).
//  Revenus (base)      = revenus attendus confirmés en début de mois, ou reçus si plus élevés ; sinon reçus à ce jour
//  Charges fixes       = payées (saisies) + prévues non encore payées (charges fixes planifiées)
//  Dépenses variables  = total du mois (sans date + datées) — le même total que toutes les analyses
//  Objectif d'épargne  = confirmé en début de mois, sinon cible du plan actif pour ce mois (capacité d'épargne du mois =
//                        revenus − fixes − variables − projets de la répartition enregistrée, marqué « plan »), sinon
//                        versements prévus des objectifs (marqué « estimé »)
//  Dépenses planifiées = dépenses prévues (planificateur) non encore payées — même règle que les charges fixes prévues
//  Reste à dépenser    = revenus − charges fixes − objectif d'épargne − dépenses variables − dépenses planifiées
//  Par jour restant    = reste ÷ jours restants (aujourd'hui compris) ; mois passé : sans objet
//  Rythme              = variables ÷ (budget variable × part du mois écoulée) : ≤ 1 neutre, ≤ 1,2 ambre, au-delà rouge
// Valeur inconnue → null, jamais 0 par défaut.
import { daysIn, occurrencesIn, type FixedCost, type Occurrence } from "@/lib/calendar/fixedCosts";
import { r2 } from "@/lib/num";

export type DayEntry = { id: string; date: string; group: "revenus" | "fixes" | "variables"; category: string; subCategory?: string; amount: number; note?: string | null;
  projectId?: string | null; accountId?: string | null; fixedCostId?: string | null; pending?: boolean };
export type MonthLine = { group: string; category: string; subCategory?: string; amount: number; undated?: number | null };
export type FlowRow = { expectedIncome?: number | null; savingsGoal?: number | null; startConfirmedAt?: string | Date | null } | null;

export type DayCell = { date: string; spent: number; income: number; categories: string[]; entries: DayEntry[]; planned: (Occurrence & { paid: boolean })[] };
export type CalendarMonth = {
  year: number; month: number; days: DayCell[];
  undated: { group: string; category: string; amount: number }[];
  totals: {
    incomeReceived: number; incomeExpected: number | null; income: number | null; incomeSource: "confirmé" | "reçu" | "estimé" | null;
    fixedPaid: number; fixedScheduled: number; fixed: number; plannedScheduled: number;
    variables: number;
    savingsGoal: number | null; savingsGoalSource: "confirmé" | "plan" | "estimé" | null;
    reste: number | null; perDay: number | null; daysLeft: number | null; pace: "neutral" | "amber" | "red"; paceRatio: number | null;
  };
  occurrences: (Occurrence & { paid: boolean; entryId: string | null })[];
};

const pad = (n: number) => String(n).padStart(2, "0");

export function computeCalendarMonth(input: { year: number; month: number; dayEntries: DayEntry[]; monthLines: MonthLine[]; fixedCosts: FixedCost[]; flow: FlowRow;
  plannedSavings: number | null; /** capacité d'épargne du mois selon le plan actif (null/absent = pas de plan) */ planSavings?: number | null;
  today?: Date; plannedItems?: { group: string; amount: number; paidEntryId?: string | null }[] }): CalendarMonth {
  const { year, month } = input; const today = input.today ?? new Date();
  const n = daysIn(year, month);
  const occ = occurrencesIn(input.fixedCosts, year, month).map((o) => {
    const e = input.dayEntries.find((d) => d.fixedCostId === o.fixedCostId);
    return { ...o, paid: !!e, entryId: e?.id ?? null };
  });
  const days: DayCell[] = Array.from({ length: n }, (_, i) => {
    const date = `${year}-${pad(month)}-${pad(i + 1)}`;
    const entries = input.dayEntries.filter((d) => d.date === date);
    const out = entries.filter((e) => e.group !== "revenus");
    return { date, entries, spent: r2(out.reduce((a, e) => a + e.amount, 0)), income: r2(entries.filter((e) => e.group === "revenus").reduce((a, e) => a + e.amount, 0)),
      categories: Array.from(new Set(out.map((e) => e.category))), planned: occ.filter((o) => o.date === date && !o.unscheduled) };
  });
  // Totaux du mois : lignes mensuelles (qui incluent déjà les montants datés enregistrés) + saisies optimistes encore en cours
  const pending = input.dayEntries.filter((d) => d.pending);
  const sumG = (g: string) => r2(input.monthLines.filter((l) => l.group === g).reduce((a, l) => a + l.amount, 0) + pending.filter((d) => d.group === g).reduce((a, d) => a + d.amount, 0));
  const undated = input.monthLines.filter((l) => (l.undated ?? (input.dayEntries.some((d) => d.category === l.category && d.group === l.group) ? 0 : l.amount)) > 0.004 && l.group !== "epargne")
    .map((l) => ({ group: l.group, category: l.category, amount: r2(l.undated ?? l.amount) }));
  const incomeReceived = sumG("revenus");
  const fixedPaid = sumG("fixes");
  const fixedScheduled = r2(occ.filter((o) => !o.paid).reduce((a, o) => a + o.amount, 0));
  const variables = sumG("variables");
  const confirmed = !!input.flow?.startConfirmedAt;
  const incomeExpected = input.flow?.expectedIncome ?? null;
  let income: number | null = null; let incomeSource: CalendarMonth["totals"]["incomeSource"] = null;
  if (incomeExpected != null) { income = Math.max(incomeExpected, incomeReceived); incomeSource = confirmed ? (incomeReceived > incomeExpected ? "reçu" : "confirmé") : "estimé"; }
  else if (incomeReceived > 0) { income = incomeReceived; incomeSource = "reçu"; }
  const fromPlan = input.flow?.savingsGoal == null && input.planSavings != null;
  const savingsGoal = input.flow?.savingsGoal ?? (fromPlan ? input.planSavings! : input.plannedSavings);
  const savingsGoalSource = input.flow?.savingsGoal != null && confirmed ? "confirmé" : fromPlan ? "plan" : savingsGoal != null ? "estimé" : null;
  const fixed = r2(fixedPaid + fixedScheduled);
  // Dépenses prévues non payées (une fois payées, elles sont dans les dépenses réelles : jamais comptées deux fois)
  const plannedScheduled = r2((input.plannedItems ?? []).filter((p) => p.group !== "revenus" && !p.paidEntryId).reduce((a, p) => a + p.amount, 0));
  const reste = income != null ? r2(income - fixed - (savingsGoal ?? 0) - variables - plannedScheduled) : null;
  const cur = today.getFullYear() === year && today.getMonth() + 1 === month;
  const future = year * 12 + month > today.getFullYear() * 12 + today.getMonth() + 1;
  const daysLeft = cur ? n - today.getDate() + 1 : future ? n : null;
  const perDay = reste != null && daysLeft ? r2(reste / daysLeft) : null;
  const budget = income != null ? income - fixed - (savingsGoal ?? 0) - plannedScheduled : null;
  const elapsed = cur ? today.getDate() / n : future ? 0 : 1;
  const paceRatio = budget != null && budget > 0 && elapsed > 0 ? variables / (budget * elapsed) : null;
  const pace = reste != null && reste < 0 ? "red" : paceRatio == null || paceRatio <= 1 ? "neutral" : paceRatio <= 1.2 ? "amber" : "red";
  return { year, month, days, undated, occurrences: occ,
    totals: { incomeReceived, incomeExpected, income, incomeSource, fixedPaid, fixedScheduled, fixed, plannedScheduled, variables, savingsGoal, savingsGoalSource, reste, perDay, daysLeft, pace, paceRatio } };
}

/** Kakeibo : piliers des dépenses variables (les charges fixes forment leur propre groupe). */
export const PILLARS = ["essentiel", "plaisir", "culture", "imprevu"] as const;
export type Pillar = (typeof PILLARS)[number];
export const PILLAR_LABEL: Record<Pillar | "none", string> = { essentiel: "Essentiel", plaisir: "Plaisir", culture: "Culture", imprevu: "Imprévu", none: "Non classé" };
const PILLAR_HINTS: [RegExp, Pillar][] = [
  [/course|aliment|supermarch|pharma|santé|sante|médec|transport|carbur|essence|loyer|énergie|electric|gaz|eau|enfant|crèche|hygi/i, "essentiel"],
  [/livre|cours|formation|musée|musee|concert|théâtre|theatre|cinéma|cinema|presse|journal|abonnement.*(presse|musique)|culture/i, "culture"],
  [/restau|bar|sortie|loisir|shopping|vêtement|vetement|voyage|vacances|cadeau|sport|jeu|hobby|resto/i, "plaisir"],
  [/répar|repar|imprévu|imprevu|amende|urgence|dépannage|depannage/i, "imprevu"],
];
/** Suggestion (à confirmer une fois dans Catégories) — jamais appliquée en silence. */
export function suggestPillar(category: string): Pillar | null { return PILLAR_HINTS.find(([re]) => re.test(category))?.[1] ?? null; }

export function pillarBreakdown(lines: MonthLine[], pillarOf: (category: string) => Pillar | null, prev: MonthLine[][]) {
  const sum = (ls: MonthLine[], p: Pillar | "none") => r2(ls.filter((l) => l.group === "variables" && (pillarOf(l.category) ?? "none") === p).reduce((a, l) => a + l.amount, 0));
  return ([...PILLARS, "none"] as (Pillar | "none")[]).map((p) => {
    const value = sum(lines, p); const hist = prev.filter((ls) => ls.some((l) => l.group === "variables"));
    const avg = hist.length ? r2(hist.reduce((a, ls) => a + sum(ls, p), 0) / hist.length) : null;
    return { pillar: p, label: PILLAR_LABEL[p], value, avg3: avg, diff: avg != null ? r2(value - avg) : null };
  }).filter((x) => x.value > 0 || (x.avg3 ?? 0) > 0);
}

/** Saisie rapide : « 12,5+8 » → 20,5 (nombres, + et − seulement ; null si invalide). */
export function parseAmountExpr(s: string): number | null {
  const t = s.replace(/\s/g, "").replace(/,/g, ".");
  if (!/^[0-9.+\-]+$/.test(t) || /[+\-]{2}|^[+]|[+\-]$/.test(t)) return null;
  const parts = t.match(/[+\-]?[0-9]*\.?[0-9]+/g); if (!parts || parts.join("") !== t) return null;
  const v = parts.reduce((a, p) => a + Number(p), 0);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
}
