// Montant actuel et cible d'un objectif à partir des autres modules (lecture seule, aucune valeur inventée).
//  Projet            : somme des montants mis de côté (versements + répartitions)
//  Réserve           : dernier solde de fin de mois connu du compte (Saisie)
//  Long terme        : valeur de marché des investissements (ou de l'épargne-pension si c'est la source)
//  Remboursement     : capital déjà remboursé de la dette liée = montant emprunté − solde restant
// Mode « manuel » : le montant que vous avez saisi. Source indisponible → null + raison.
import { calculatedTarget, type GoalInput, type GoalType } from "@/lib/goals/plan";
import type { AllocGoal, GoalSource } from "@/lib/goals/sources";

export type GoalRow = {
  id: string; name: string; type: GoalType; targetMode: string; targetAmount: number; targetDate: string | null; reserveMonths: number | null; period: string | null;
  priority: number; fundingSource: string | null; currentMode: string; currentAmount: number | null; monthlyPlanned: number | null; expectedReturnPct: number | null;
  status: string; linkedCategory: string | null; debtId: string | null; archived: boolean; closingSummary: any; closedAt: string | null; createdAt: string;
  lines: { id: string; name: string; budget: number | null; order: number }[];
  contributions: { id: string; year: number; month: number; amount: number; source: string }[];
  daySpending?: { year: number; month: number; group: string; category: string; amount: number; projectLineId: string | null }[];
};
export type Sources = { liquid: number | null; investments: number | null; pension: number | null; avgFixed: number | null;
  debts: { id: string; amount: number; remaining: number | null; label: string }[] };

const r2 = (x: number) => Math.round(x * 100) / 100;

export function resolveGoal(g: GoalRow, s: Sources): { input: GoalInput; currentSource: string; targetSource: string; reasons: string[] } {
  const reasons: string[] = [];
  let target: number | null = g.targetAmount; let targetSource = "Cible fixe";
  const debt = g.debtId ? s.debts.find((d) => d.id === g.debtId) : null;
  if (g.targetMode === "calculated") {
    if (g.type === "debt") { target = debt ? debt.amount : null; targetSource = debt ? `Montant emprunté (${debt.label})` : "Dette liée introuvable"; }
    else { target = calculatedTarget(g.type, { reserveMonths: g.reserveMonths, avgFixed: s.avgFixed }); targetSource = `${g.reserveMonths ?? "?"} mois de charges fixes moyennes`;
      if (target == null) reasons.push("Charges fixes moyennes inconnues (moins de 3 mois saisis)"); }
  }
  let current: number | null = null; let currentSource = "Saisie manuelle";
  if (g.currentMode === "manual") { current = g.currentAmount; if (current == null) reasons.push("Montant actuel à saisir"); }
  else if (g.type === "project") { current = r2(g.contributions.reduce((a, c) => a + c.amount, 0)); currentSource = "Montants mis de côté"; }
  else if (g.type === "reserve") { current = s.liquid; currentSource = "Dernier solde du compte (Saisie)"; if (current == null) reasons.push("Aucun solde de fin de mois saisi"); }
  else if (g.type === "wealth") {
    if (g.fundingSource === "epargne-pension") { current = s.pension; currentSource = "Valeur de l'épargne-pension"; }
    else { current = s.investments; currentSource = "Valeur de marché des investissements"; }
    if (current == null) reasons.push("Valeur indisponible (prix manquants)");
  } else if (g.type === "debt") {
    current = debt && debt.remaining != null ? r2(debt.amount - debt.remaining) : null; currentSource = "Capital remboursé";
    if (!debt) reasons.push("Liez une dette (Patrimoine › Dettes)");
  }
  return { input: { id: g.id, name: g.name, type: g.type, priority: g.priority, target, current, targetDate: g.targetDate ? new Date(g.targetDate) : null,
    monthlyPlanned: g.monthlyPlanned, expectedReturnPct: g.type === "wealth" ? g.expectedReturnPct : null,
    contributions: g.type === "project" ? g.contributions : undefined }, currentSource, targetSource, reasons };
}

/** Objectif tel que la répartition des sources le lit : cible RÉSOLUE (fixe ou calculée, ex. réserve =
 *  N mois de charges fixes), jamais null par simple mode « calculé » (sinon besoin infini en cascade). */
export function allocGoalOf(g: GoalRow & { sources?: unknown }, s: Sources): AllocGoal {
  return { id: g.id, name: g.name, priority: g.priority, target: resolveGoal(g, s).input.target, createdAt: g.createdAt,
    sources: (Array.isArray(g.sources) ? g.sources : []) as GoalSource[], contributions: g.contributions };
}

/** Dépenses d'un projet : lignes de saisie taguées « Projet », plus celles de la catégorie liée (sans autre projet). */
export function projectSpending(entries: { year: number; month: number; group: string; category: string; amount: number; projectId?: string | null; projectLineId?: string | null }[], g: Pick<GoalRow, "id" | "linkedCategory" | "daySpending">) {
  const monthly = entries.filter((e) => e.group !== "revenus" && (e.projectId === g.id || (!e.projectId && g.linkedCategory && e.category === g.linkedCategory)));
  const covered = new Set(monthly.map((e) => `${e.year}-${e.month}|${e.category}`));
  // lignes datées : comptées seulement si toute la catégorie du mois n'est pas déjà liée (jamais deux fois)
  const dated = (g.daySpending ?? []).filter((d) => d.group !== "revenus" && !covered.has(`${d.year}-${d.month}|${d.category}`));
  return [...monthly.map((e) => ({ year: e.year, month: e.month, category: e.category, amount: e.amount, lineId: e.projectId === g.id ? e.projectLineId ?? null : null, auto: e.projectId !== g.id })),
    ...dated.map((d) => ({ year: d.year, month: d.month, category: d.category, amount: d.amount, lineId: d.projectLineId ?? null, auto: false }))];
}
