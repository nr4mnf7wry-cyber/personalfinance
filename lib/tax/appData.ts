// Données reprises des autres modules pour la fiche fiscale. Réutilise les calculs existants
// (lib/tax/investments.ts, lib/finance/valuation.ts, lib/finance/loan.ts) : une seule source de vérité par règle.
import { loanTimeline } from "@/lib/finance/loan";
import { pensionContributionsByYear } from "@/lib/finance/valuation";
import { sameNameKey } from "@/lib/fplan/adapters";
import { rateOf, type Rates } from "@/lib/fx/rates";
import { emptyAppData, type AppTaxData } from "@/lib/tax/engine";
import { regulatedSavings, dividendExemption, capitalGains, employerEquityTax, type InterestLine } from "@/lib/tax/investments";
import type { TaxParam } from "@/lib/tax/params";
import { emptyProfile, type Mortgage, type TaxProfile } from "@/lib/tax/profile";
import type { SalarySummary } from "@/lib/tax/salary";

export type SnapshotLike = {
  transactions: any[]; instruments: any[]; dividends: any[]; histories: Record<string, any[]>; rates: Rates;
  debts: any[]; entries: { year: number; month: number; group: string; category: string; amount: number }[];
  employer: { instrumentIds: Set<string> }; listedMarketValue: number | null; listedInvestedCapital?: number | null;
};

export function buildAppData(s: SnapshotLike, interest: InterestLine[], params: TaxParam[], year: number): AppTaxData {
  const a = emptyAppData();
  const tx = s.transactions ?? [];
  const inst = (id: string | null | undefined) => s.instruments.find((i: any) => i.id === id);

  // Épargne-pension (produits marqués « épargne-pension » dans Placements)
  const pensionIds = new Set<string>(s.instruments.filter((i: any) => i.isPensionSavings).map((i: any) => i.id));
  if (pensionIds.size) a.pensionSavingsFromInvestments = pensionContributionsByYear(tx, pensionIds)[year] ?? 0;

  // Dividendes
  const divs = s.dividends.filter((d: any) => new Date(d.date).getFullYear() === year);
  if (divs.length) {
    const d = dividendExemption(params, year, s.dividends.map((x: any) => ({ ...x, instrumentType: inst(x.instrumentId)?.type ?? "unclassified" })), s.rates);
    a.dividends = { gross: d.totals.gross, withheld: d.totals.withheld, recoverable: d.ok ? d.recoverable : null, reason: d.ok ? undefined : (d as any).reason };
  }
  // Intérêts
  const reg = regulatedSavings(params, year, interest);
  if (reg.ok) a.regulatedInterest = reg.perHolder.map((h) => ({ holder: h.holder, gross: h.gross, exempt: h.exempt, taxable: h.taxable, withheld: h.withheld }));
  else {
    // paramètre absent : les intérêts restent repris (montants saisis), signalés « manquant »
    const regLines = interest.filter((i) => i.incomeYear === year && i.isRegulated);
    if (regLines.length) a.regulatedInterestMissing = { gross: regLines.reduce((x, i) => x + i.grossInterest, 0), withheld: regLines.reduce((x, i) => x + i.withholdingTax, 0), reason: (reg as any).reason };
  }
  const other = interest.filter((i) => i.incomeYear === year && !i.isRegulated);
  if (other.length) a.otherInterest = { gross: other.reduce((x, i) => x + i.grossInterest, 0), withheld: other.reduce((x, i) => x + i.withholdingTax, 0) };

  // Transactions de l'année : TOB, Reynders
  const yearTx = tx.filter((t: any) => new Date(t.date).getFullYear() === year);
  if (yearTx.length) {
    let paid = 0;
    for (const t of yearTx) { const v = (t.tob ?? 0) * rateOf(s.rates, t.currency); paid += v; a.tobByMonth[new Date(t.date).getMonth()] += v; }
    a.tob = { paid };
    const rey = yearTx.reduce((x: number, t: any) => x + (t.reyndersTax ?? 0) * rateOf(s.rates, t.currency), 0);
    if (rey > 0) a.reynders = rey;
  }
  // Plus-values (calcul par lot du module Placements)
  const cg = capitalGains(params, year, tx, s.instruments, s.histories, s.rates);
  const hasSales = yearTx.some((t: any) => t.type === "vente");
  if (hasSales || cg.ok) {
    const rate = params.find((p) => p.key === "cgt.rate" && p.incomeYear === year)?.value ?? null;
    // ventes laissées hors du résultat net : le montant affiché est incomplet
    const nameOf = (k: string) => inst(k)?.name ?? k;
    const refFr = cg.referenceLabel ? ` du ${cg.referenceLabel}` : "";
    const incomplete = [
      ...cg.unknownReference.map((k) => `Cours de référence${refFr} manquant : ventes de ${nameOf(k)} non estimées.`),
      ...cg.employerBasisUnknown.map((k) => `Valeur d'acquisition des actions de l'employeur inconnue : ventes de ${nameOf(k)} non estimées.`),
      // estimations à vérifier (taux de change du jour, cours de référence d'une autre date)
      ...cg.toVerify,
    ];
    a.cgt = { estimatedTax: cg.ok ? cg.estimatedTax : null, withheld: cg.withheld, net: cg.net, exemption: cg.ok ? cg.exemption : null, unusedExemption: cg.ok ? cg.unusedExemption : null, ratePct: rate, reason: cg.ok ? undefined : (cg as any).reason, incomplete };
  }
  a.securitiesAccountValue = s.listedMarketValue ?? null;
  a.unrealizedGain = s.listedMarketValue != null && s.listedInvestedCapital != null ? s.listedMarketValue - s.listedInvestedCapital : null;
  // Actions de l'employeur (avantage déjà imposé via la paie : information)
  const emp = employerEquityTax(params, year, tx, s.dividends, s.employer.instrumentIds, s.rates);
  if (emp.lots.length) a.employerEquity = { recognized: emp.recognizedTotal, estimated: emp.estimatedTotal, payrollWithheld: emp.payrollWithheldTotal };

  // Dettes : intérêts et capital remboursés dans l'année (échéancier rejoué avec les remboursements
  // anticipés datés ; plus aucune mensualité après la clôture). Le capital remboursé par anticipation
  // n'est pas compté dans « capital » (mensualités uniquement).
  for (const d of s.debts ?? []) {
    const start = new Date(d.startDate);
    if (start.getFullYear() > year) continue;
    const rows = loanTimeline(d).rows;
    const inYear = rows.filter((r) => r.date.getFullYear() === year);
    if (!inYear.length) continue;
    a.loans.push({ debtId: d.id, label: d.name, type: d.type, startYear: start.getFullYear(), interest: inYear.reduce((x, r) => x + r.interest, 0), capital: inYear.reduce((x, r) => x + r.principal, 0) });
  }
  // Budget : dépenses de l'année par catégorie
  for (const e of s.entries ?? []) {
    if (e.year !== year || (e.group !== "fixes" && e.group !== "variables")) continue;
    a.expensesByCategory[e.category] = (a.expensesByCategory[e.category] ?? 0) + e.amount;
  }
  return a;
}

/** Profil jamais enregistré : prêts et véhicules repris des autres modules, le reste vide (à confirmer). */
export function initialProfile(app: AppTaxData): { profile: TaxProfile; prefilled: Set<string> } {
  const profile = emptyProfile(); const prefilled = new Set<string>();
  for (const l of app.loans.filter((l) => l.type === "house" || l.type === "real_estate_investment")) {
    profile.mortgages.push({ label: l.label, debtId: l.debtId, propertyIndex: null, contractYear: l.startYear, interestPaid: null, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null });
    prefilled.add(`m${profile.mortgages.length - 1}`);
  }
  for (const l of app.loans.filter((l) => l.type === "car")) { profile.vehicles.push({ label: l.label, annualTax: null, registrationTax: null }); prefilled.add(`v${profile.vehicles.length - 1}`); }
  return { profile, prefilled };
}
/** Fiches de paie : complètent les champs salariés VIDES du profil, jamais ceux qui sont saisis. */
export function fillSalary(p: TaxProfile, i: number, s: SalarySummary | null, linked: Set<string> = new Set()): void {
  const e = p.persons[i]?.employee; if (!e || !s || e.grossTaxable != null || s.grossTaxable == null) return;
  e.grossTaxable = s.grossTaxable; e.monthsCovered = s.monthsCovered; linked.add(`p${i}.gross`);
  if (e.socialContrib == null && s.socialContrib != null) { e.socialContrib = s.socialContrib; linked.add(`p${i}.ssc`); }
  if (e.withholding == null && s.withholding != null) { e.withholding = s.withholding; linked.add(`p${i}.withholding`); }
  if (!s.estimated) return;
  e.estimated = true; e.csssWithheld ??= s.csss ?? null; e.benefitsIncluded ??= s.benefits || null; e.workBonusA ??= s.workBonusA || null; e.workBonusB ??= s.workBonusB || null; e.thirteenth ??= s.thirteenth ?? null; e.holidayPay ??= s.holidayPay ?? null;
}
/** Prêt du profil ↔ dette : par identifiant ; une dette réunie dans un compte à deux en a reçu un nouveau, elle est alors
 *  reconnue à son nom, sinon à son année si une seule correspond. */
export function loanOf(m: Mortgage, loans: AppTaxData["loans"]) {
  if (!m.debtId) return null; const exact = loans.find((l) => l.debtId === m.debtId); if (exact) return exact;
  const one = (l: AppTaxData["loans"]) => (l.length === 1 ? l[0] : null); const housing = loans.filter((l) => l.type === "house" || l.type === "real_estate_investment");
  return one(housing.filter((l) => sameNameKey(l.label) === sameNameKey(m.label))) ?? one(housing.filter((l) => l.startYear === m.contractYear));
}

/** Revenus nets saisis dans le Budget pour l'année (repère : le profil fiscal a besoin du BRUT). */
export function budgetNetIncome(entries: SnapshotLike["entries"], year: number) {
  const rows = (entries ?? []).filter((e) => e.year === year && e.group === "revenus");
  return { total: rows.reduce((a, e) => a + e.amount, 0), months: new Set(rows.map((e) => e.month)).size };
}

/** Complète les prêts du profil avec les montants calculés depuis le module Dettes (si non saisis). */
export function withLinkedData(p: TaxProfile, app: AppTaxData): { profile: TaxProfile; linked: Set<string> } {
  const out: TaxProfile = JSON.parse(JSON.stringify(p)); const linked = new Set<string>();
  out.mortgages.forEach((m, k) => {
    const loan = loanOf(m, app.loans);
    if (!loan) return;
    if (m.interestPaid == null) { m.interestPaid = Math.round(loan.interest * 100) / 100; linked.add(`m${k}.interest`); }
    if (m.capitalPaid == null) { m.capitalPaid = Math.round(loan.capital * 100) / 100; linked.add(`m${k}.capital`); }
  });
  return { profile: out, linked };
}
