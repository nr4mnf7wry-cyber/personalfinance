// Calendrier du mois — calcul UNIQUE partagé par Saisie et Flux (mêmes chiffres partout).
//  Revenus             = mois terminé : ce qui est reçu ; mois en cours ou à venir : les revenus attendus que vous avez indiqués,
//                        ou ce qui est reçu et prévu si c'est plus élevé ; sans montant indiqué : reçu + prévu + revenus
//                        habituels pas encore reçus (lib/calendar/usual.ts), marqué « estimé »
//  Charges fixes       = saisies + planifiées pas encore payées + habituelles ni saisies ni planifiées (« estimé »).
//                        Une charge planifiée est payée si une ligne datée lui est liée, si une ligne datée de sa catégorie a le
//                        même montant, ou si le total du mois de sa catégorie est déjà saisi : jamais comptée deux fois.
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
import type { UsualLine } from "@/lib/calendar/usual";
import { r2 } from "@/lib/num";

export type DayEntry = { id: string; date: string; group: "revenus" | "fixes" | "variables"; category: string; subCategory?: string; amount: number; note?: string | null;
  projectId?: string | null; accountId?: string | null; fixedCostId?: string | null; pending?: boolean };
export type MonthLine = { group: string; category: string; subCategory?: string; amount: number; undated?: number | null };
export type FlowRow = { expectedIncome?: number | null; savingsGoal?: number | null; startConfirmedAt?: string | Date | null } | null;

export type DayCell = { date: string; spent: number; income: number; categories: string[]; entries: DayEntry[]; planned: MonthOccurrence[] };
/** Charge planifiée du mois. `covered` : part déjà saisie sans date dans le total de sa catégorie. */
export type MonthOccurrence = Occurrence & { paid: boolean; entryId: string | null; covered: number };
export type CalendarMonth = {
  year: number; month: number; days: DayCell[];
  undated: { group: string; category: string; amount: number }[];
  /** habituels, ni reçus ni saisis ni prévus ce mois-ci (vide : mois terminé, ou revenus déjà indiqués) */
  usual: UsualLine[];
  totals: {
    incomeReceived: number; incomeExpected: number | null; /** rentrées prévues, pas encore reçues */ incomePlanned: number;
    income: number | null; incomeSource: "confirmé" | "reçu" | "estimé" | null;
    fixedPaid: number; fixedScheduled: number; /** habituelles, estimées */ fixedUsual: number; fixed: number; /** faux : aucune charge fixe saisie, planifiée ni habituelle (compte neuf) */ fixedKnown: boolean; plannedScheduled: number;
    variables: number;
    savingsGoal: number | null; savingsGoalSource: "confirmé" | "plan" | "estimé" | null;
    reste: number | null; perDay: number | null; daysLeft: number | null; pace: "neutral" | "amber" | "red"; paceRatio: number | null;
  };
  occurrences: MonthOccurrence[];
};

const pad = (n: number) => String(n).padStart(2, "0");

const EPS = 0.005;
/** Part sans date d'une ligne du mois (null = saisie mensuelle classique : tout le montant, sauf s'il existe des lignes datées). */
const undatedOf = (l: MonthLine, days: DayEntry[]) => l.undated ?? (days.some((d) => d.category === l.category && d.group === l.group) ? 0 : l.amount);

/**
 * Charges planifiées du mois et ce qui les paie déjà :
 *  1. la ligne datée liée à la charge (« Payé ») ; 2. une ligne datée de la même catégorie et du même montant ;
 *  3. le montant sans date de la catégorie (Totaux du mois) : il remplace la prévision si une seule charge reste due
 *     dans la catégorie (c'est son vrai montant), sinon il paie d'abord celle du même montant, puis dans l'ordre des dates.
 */
export function settleOccurrences(occ: Occurrence[], days: DayEntry[], lines: MonthLine[], plannedPayments: Set<string> = new Set()): MonthOccurrence[] {
  const used = new Set<string>();
  const out: MonthOccurrence[] = occ.map((o) => { const e = days.find((d) => d.fixedCostId === o.fixedCostId); if (e) used.add(e.id); return { ...o, paid: !!e, entryId: e?.id ?? null, covered: 0 }; });
  for (const o of out) {
    if (o.paid) continue;
    const e = days.find((d) => d.group === "fixes" && d.category === o.category && !d.fixedCostId && !used.has(d.id) && !plannedPayments.has(d.id) && Math.abs(d.amount - o.amount) < EPS);
    if (e) { used.add(e.id); o.paid = true; o.entryId = e.id; }
  }
  for (const category of Array.from(new Set(out.filter((o) => !o.paid).map((o) => o.category)))) {
    let pool = r2(lines.filter((l) => l.group === "fixes" && l.category === category).reduce((a, l) => a + undatedOf(l, days), 0));
    const due = out.filter((o) => !o.paid && o.category === category).sort((a, b) => a.date.localeCompare(b.date));
    if (pool < EPS) continue;
    if (due.length === 1) { due[0].covered = pool; due[0].paid = true; continue; }
    const same = due.find((o) => Math.abs(o.amount - pool) < EPS); if (same) { same.covered = pool; same.paid = true; continue; }
    for (const o of due) { if (pool < EPS) break; o.covered = r2(Math.min(pool, o.amount)); o.paid = o.covered >= o.amount - EPS; pool = r2(pool - o.covered); }
  }
  return out;
}

/** Part sans date gardée quand une charge planifiée reçoit son paiement daté : ce qui paie déjà une AUTRE charge de la catégorie
 *  (le loyer de l'un, saisi dans le total du mois) n'est jamais repris. Avant ce paiement : `days` et `lines` du mois. */
export function undatedKept(occ: Occurrence[], days: DayEntry[], lines: MonthLine[], fixedCostId: string, category: string, amount: number): number {
  const pool = r2(lines.filter((l) => l.group === "fixes" && l.category === category).reduce((a, l) => a + undatedOf(l, days), 0));
  const others = settleOccurrences(occ, days, lines).filter((o) => o.category === category && o.fixedCostId !== fixedCostId).reduce((a, o) => a + o.covered, 0);
  return r2(Math.max(Math.min(others, pool), pool - amount));
}

export function computeCalendarMonth(input: { year: number; month: number; dayEntries: DayEntry[]; monthLines: MonthLine[]; fixedCosts: FixedCost[]; flow: FlowRow;
  plannedSavings: number | null; /** capacité d'épargne du mois selon le plan actif (null/absent = pas de plan) */ planSavings?: number | null;
  today?: Date; plannedItems?: { group: string; category?: string; amount: number; paidEntryId?: string | null }[];
  /** montants habituels du mois (lib/calendar/usual.ts), calculés par /api/days */ usual?: UsualLine[] }): CalendarMonth {
  const { year, month } = input; const today = input.today ?? new Date();
  const n = daysIn(year, month);
  const cur = today.getFullYear() === year && today.getMonth() + 1 === month;
  const future = year * 12 + month > today.getFullYear() * 12 + today.getMonth() + 1;
  const plannedItems = input.plannedItems ?? []; const payments = new Set(plannedItems.flatMap((p) => (p.paidEntryId ? [p.paidEntryId] : [])));
  const occ = settleOccurrences(occurrencesIn(input.fixedCosts, year, month), input.dayEntries, input.monthLines, payments);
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
  const undated = input.monthLines.filter((l) => undatedOf(l, input.dayEntries) > 0.004 && l.group !== "epargne")
    .map((l) => ({ group: l.group, category: l.category, amount: r2(l.undated ?? l.amount) }));
  const incomeReceived = sumG("revenus");
  const incomeExpected = input.flow?.expectedIncome ?? null;
  const incomePlanned = r2(plannedItems.filter((p) => p.group === "revenus" && !p.paidEntryId).reduce((a, p) => a + p.amount, 0));
  // Habituels : jamais pour un mois terminé, ni si la catégorie est déjà saisie (même à 0), prévue ou planifiée. Un revenu
  // reçu ou prévu de moins de la moitié du montant habituel est un extra (petite prime, remboursement) : il s'y ajoute.
  const lines = [...input.monthLines, ...pending]; const taken = new Set(lines.filter((l) => l.group === "fixes" || l.amount === 0).map((l) => `${l.group}|${l.category}`));
  for (const p of plannedItems) if (p.group === "fixes") taken.add(`fixes|${p.category ?? ""}`);
  for (const o of occ) taken.add(`fixes|${o.category}`);
  const incomeOf = (c: string) => [...lines.filter((l) => l.group === "revenus" && l.category === c), ...plannedItems.filter((p) => p.group === "revenus" && !p.paidEntryId && p.category === c)].reduce((a, l) => a + l.amount, 0);
  const usual = !cur && !future ? [] : (input.usual ?? []).filter((u) => !taken.has(`${u.group}|${u.category}`) && (u.group === "fixes" || (incomeExpected == null && incomeOf(u.category) < u.amount / 2)));
  const usualOf = (g: string) => r2(usual.filter((u) => u.group === g).reduce((a, u) => a + u.amount, 0));
  const fixedPaid = sumG("fixes"), fixedUsual = usualOf("fixes");
  const fixedScheduled = r2(occ.filter((o) => !o.paid).reduce((a, o) => a + o.amount - o.covered, 0));
  const variables = sumG("variables");
  const confirmed = !!input.flow?.startConfirmedAt;
  let income: number | null = null; let incomeSource: CalendarMonth["totals"]["incomeSource"] = null;
  if (!cur && !future && (incomeReceived > 0 || incomeExpected == null)) { if (incomeReceived > 0) { income = incomeReceived; incomeSource = "reçu"; } }
  else if (incomeExpected != null) {
    const sure = r2(incomeReceived + incomePlanned); income = Math.max(incomeExpected, sure);
    incomeSource = !confirmed || (sure > incomeExpected && incomePlanned > 0) ? "estimé" : sure > incomeExpected ? "reçu" : "confirmé";
  } else {
    const open = r2(incomePlanned + usualOf("revenus"));
    if (incomeReceived + open > 0) { income = r2(incomeReceived + open); incomeSource = open > 0 ? "estimé" : "reçu"; }
  }
  const fromPlan = input.flow?.savingsGoal == null && input.planSavings != null;
  const savingsGoal = input.flow?.savingsGoal ?? (fromPlan ? input.planSavings! : input.plannedSavings);
  const savingsGoalSource = input.flow?.savingsGoal != null && confirmed ? "confirmé" : fromPlan ? "plan" : savingsGoal != null ? "estimé" : null;
  const fixed = r2(fixedPaid + fixedScheduled + fixedUsual);
  const fixedKnown = occ.length > 0 || lines.some((l) => l.group === "fixes") || usual.some((u) => u.group === "fixes");
  // Dépenses prévues non payées (une fois payées, elles sont dans les dépenses réelles : jamais comptées deux fois)
  const plannedScheduled = r2(plannedItems.filter((p) => p.group !== "revenus" && !p.paidEntryId).reduce((a, p) => a + p.amount, 0));
  const reste = income != null ? r2(income - fixed - (savingsGoal ?? 0) - variables - plannedScheduled) : null;
  const daysLeft = cur ? n - today.getDate() + 1 : future ? n : null;
  const perDay = reste != null && daysLeft ? r2(reste / daysLeft) : null;
  const budget = income != null ? income - fixed - (savingsGoal ?? 0) - plannedScheduled : null;
  const elapsed = cur ? today.getDate() / n : future ? 0 : 1;
  const paceRatio = budget != null && budget > 0 && elapsed > 0 ? variables / (budget * elapsed) : null;
  const pace = reste != null && reste < 0 ? "red" : paceRatio == null || paceRatio <= 1 ? "neutral" : paceRatio <= 1.2 ? "amber" : "red";
  return { year, month, days, undated, occurrences: occ, usual,
    totals: { incomeReceived, incomeExpected, incomePlanned, income, incomeSource, fixedPaid, fixedScheduled, fixedUsual, fixed, fixedKnown, plannedScheduled, variables, savingsGoal, savingsGoalSource, reste, perDay, daysLeft, pace, paceRatio } };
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
