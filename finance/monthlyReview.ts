// Revue mensuelle : phrases courtes, chaque chiffre accompagné de son calcul (« trace »).
import { displayCategory } from "@/lib/budget/categoryNames";
import type { MonthTotals } from "@/lib/finance/aggregate";
import { formatEur, num } from "@/lib/format";

export type ReviewLine = { text: string; trace: string; tone?: "positive" | "negative" | "neutral" };
export type ReviewSection = { title: string; lines: ReviewLine[] };
export type MonthlyReviewContent = { year: number; month: number; generatedAt: string; sections: ReviewSection[] };

const eur = (v: number) => formatEur(v, 0);
const signed = (v: number) => `${v >= 0 ? "+" : "−"}${eur(Math.abs(v))}`;
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export type ReviewInput = {
  year: number; month: number; now: Date;
  monthTotals: MonthTotals[];
  budget: { totalBudget: number; actualBudgeted: number } | null;
  categoryActuals: { name: string; actual: number; avgPrev: number | null }[]; // dépenses par catégorie du mois et moyenne des 3 mois précédents
  netWorth: { start: number | null; end: number | null; liquidDelta: number | null; investDelta: number | null; netInvested: number; debtDelta: number | null };
  dividendsNet: number;
  goals: { name: string; target: number; current: number; status?: string }[];
  pension: { year: number; remaining: number; ceiling: number } | null;
};

export function isMonthComplete(t: MonthTotals | undefined, year: number, month: number, now: Date) {
  const closed = year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1);
  return !!t && closed && t.hasBalances && (t.revenus > 0 || t.depenses > 0);
}

export function buildMonthlyReview(i: ReviewInput): MonthlyReviewContent {
  const t = i.monthTotals.find((m) => m.year === i.year && m.month === i.month)!;
  const idx = i.monthTotals.indexOf(t);
  const prev = i.monthTotals.slice(Math.max(0, idx - 3), idx);
  const avg = (f: (m: MonthTotals) => number | null) => {
    const v = prev.map(f).filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const label = `${MONTHS[i.month - 1]} ${i.year}`;
  const sections: ReviewSection[] = [];

  // 1. Flux du mois
  const lines: ReviewLine[] = [];
  const avgRev = avg((m) => m.revenus), avgDep = avg((m) => m.depenses), avgSav = avg((m) => m.epargne);
  lines.push({ text: `Revenus : ${eur(t.revenus)}${avgRev != null ? ` (${signed(t.revenus - avgRev)} par rapport à la moyenne des ${prev.length} mois précédents)` : ""}.`, trace: `Somme des catégories « revenus » de ${label}${avgRev != null ? ` ; moyenne = ${eur(avgRev)}` : ""}.` });
  lines.push({ text: `Dépenses : ${eur(t.depenses)}${avgDep != null ? ` (${signed(t.depenses - avgDep)} par rapport à la moyenne)` : ""}.`, trace: `Fixes ${eur(t.fixes)} + variables ${eur(t.variables)}.`, tone: avgDep != null && t.depenses > avgDep * 1.1 ? "negative" : "neutral" });
  if (t.epargne != null) lines.push({ text: `Épargne : ${eur(t.epargne)}, soit ${num(t.savingsRate as number, 1)} % des revenus${avgSav != null ? ` (moyenne : ${eur(avgSav)})` : ""}.`, trace: `Variation des soldes du compte + investi net (${eur(t.netInvested)}) ; taux = épargne ÷ revenus.`, tone: t.epargne >= 0 ? "positive" : "negative" });
  if ((t.employerEquity ?? 0) > 0 || t.employerEquityIncomplete) lines.push({
    text: t.employerEquityIncomplete ? `Actions reçues de l'employeur : ${eur(t.employerEquity ?? 0)} au moins (une valeur à l'acquisition manque).` : `Actions reçues de l'employeur : ${eur(t.employerEquity)}.`,
    trace: "Valeur à l'acquisition des actions de matching, gratuites et RSU acquises ce mois, + décote des achats via le plan. Ligne séparée : elles ne comptent pas dans votre épargne.",
  });
  if (i.budget && i.budget.totalBudget > 0) {
    const d = i.budget.totalBudget - i.budget.actualBudgeted;
    lines.push({ text: d >= 0 ? `Limites indicatives respectées : ${eur(d)} sous les repères (${eur(i.budget.totalBudget)}).` : `Limites indicatives dépassées de ${eur(-d)} (repères : ${eur(i.budget.totalBudget)}).`, trace: "Catégories variables avec une limite indicative activée : repère − dépensé.", tone: d >= 0 ? "positive" : "negative" });
  }
  sections.push({ title: "Le mois en chiffres", lines });

  // 2. Patrimoine
  const nw = i.netWorth;
  if (nw.start != null && nw.end != null && nw.liquidDelta != null && nw.investDelta != null) {
    const market = nw.investDelta - nw.netInvested;
    const debt = -(nw.debtDelta ?? 0);
    sections.push({ title: "Patrimoine", lines: [
      { text: `Patrimoine net : ${signed(nw.end - nw.start)} sur le mois (${eur(nw.end)} fin ${MONTHS[i.month - 1]}).`, trace: `Liquidités + investissements cotés (valeur de marché) − dettes, en fin de mois.`, tone: nw.end >= nw.start ? "positive" : "negative" },
      { text: `Dont épargne : ${signed((t.epargne ?? nw.liquidDelta + nw.netInvested))} ; effet de marché : ${signed(market)}${debt ? ` ; remboursement de dettes : ${signed(debt)}` : ""}.`, trace: `Effet de marché = variation de la valeur des placements (${signed(nw.investDelta)}) − investi net (${signed(nw.netInvested)}).` },
      ...(i.dividendsNet ? [{ text: `Dividendes nets perçus : ${eur(i.dividendsNet)}.`, trace: "Somme des dividendes nets du mois." } as ReviewLine] : []),
    ] });
  } else {
    sections.push({ title: "Patrimoine", lines: [{ text: "Variation du patrimoine non calculable : soldes ou prix manquants en début ou fin de mois.", trace: "Il faut les soldes et un prix pour chaque position aux deux dates." }] });
  }

  // 3. Plus grands écarts par catégorie
  const diffs = i.categoryActuals.filter((c) => c.avgPrev != null).map((c) => ({ ...c, d: c.actual - (c.avgPrev as number) }))
    .filter((c) => Math.abs(c.d) >= 20).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3);
  if (diffs.length) sections.push({ title: "Plus grands écarts", lines: diffs.map((c) => ({
    text: `${displayCategory(c.name)} : ${eur(c.actual)} (${signed(c.d)} par rapport à sa moyenne).`, trace: `Moyenne des 3 mois précédents : ${eur(c.avgPrev as number)}.`, tone: c.d > 0 ? "negative" : "positive" })) });

  // 4. Objectifs
  if (i.goals.length) sections.push({ title: "Objectifs", lines: i.goals.map((g) => ({
    text: `${g.name} : ${num(Math.min(100, g.target > 0 ? (g.current / g.target) * 100 : 0), 0)} %${g.status ? `, ${g.status.toLowerCase()}` : ""} (${eur(g.current)} sur ${eur(g.target)}).`, trace: "Montant actuel selon la source de l'objectif (montants mis de côté, solde, investissements ou capital remboursé) ÷ cible ; statut comparé au versement requis (Projets & objectifs)." })) });

  // 5. Fiscalité
  if (i.pension && i.pension.remaining > 0) sections.push({ title: "Fiscalité", lines: [{
    text: `Épargne-pension ${i.pension.year} : encore ${eur(i.pension.remaining)} de marge avant le plafond de ${eur(i.pension.ceiling)}.`, trace: "Plafond du régime choisi − versements de l'année (paramètres fiscaux)." }] });

  return { year: i.year, month: i.month, generatedAt: i.now.toISOString(), sections };
}
