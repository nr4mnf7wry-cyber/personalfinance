// Salaire mois par mois → fiscalité. Pur, testé (tests/salary.test.ts).
//  ONSS estimée        = brut × ssc.employee.rate (mois normaux, 13e mois, arriérés). Pécule de vacances et prime
//                        collective : traitement particulier → « À vérifier » tant que la fiche de paie n'est pas saisie.
//  Imposable estimé    = brut − ONSS + avantages de toute nature
//  Précompte déduit    = brut − ONSS − CSSS − autres retenues personnelles + indemnités nettes − net perçu
//                        (sans fiche de paie, la CSSS est inconnue : le montant obtenu = précompte + CSSS, signalé comme tel)
//  Précompte théorique = formule-clé de l'annexe III (lib/tax/net) ; paramètre manquant → indisponible, jamais deviné.
//  Un écart au-delà de la tolérance est montré « Écart non expliqué » : il n'est JAMAIS versé en silence dans « impôts payés ».
import { r2 } from "@/lib/num";
import { householdOf, monthPay, yearPay, type Household, type PayKind } from "@/lib/tax/net";
import { getParam, type TaxParam } from "@/lib/tax/params";
import { emptyProfile, type TaxProfile } from "@/lib/tax/profile";
import { SALARY_KINDS } from "@/lib/tax/salaryKinds";
import type { SalaryLine, Ledger } from "@/lib/tax/salarySchema";
export { SALARY_KINDS };

export type SalaryKind = (typeof SALARY_KINDS)[number];
export const KIND_LABEL: Record<SalaryKind, string> = { normal: "Salaire", pecule: "Pécule de vacances", treizieme: "13e mois", prime: "Prime collective", arrieres: "Arriérés" };
const STANDARD_ONSS: SalaryKind[] = ["normal", "treizieme", "arrieres"];
/** Tolérance d'affichage d'un écart (réglage de l'application, pas une règle fiscale). */
export const RECONCILE_TOLERANCE = 25;

export type { SalaryLine, Ledger } from "@/lib/tax/salarySchema";
export type SourceBadge = "Saisie mensuelle" | "Fiche de paie" | "Calculé" | "Estimé" | "Manuel";

/** Précompte théorique d'un mois normal, d'après sa situation familiale (lib/tax/net). null + raisons si un paramètre manque. */
export function theoreticalWithholding(line: SalaryLine, params: TaxParam[], year: number, h: Household = ALONE) {
  const of = (csss?: number) => monthPay(line.gross ?? 0, line.payslip?.benefitsInKind ?? line.benefitsInKind ?? 0, line.month, h, params, year, { csss });
  const full = of(), r = full.ok ? full : of(0); // sans barème de la cotisation spéciale : le précompte seul
  return r.ok ? { value: r.pay.withholding, csss: full.ok ? full.pay.csss : null, missing: [] as string[] } : { value: null, csss: null, missing: r.missing };
}
const ALONE: Household = { joint: false, spouseIncome: true, children: 0, singleParent: false, disabled: false };

export type MonthEstimate = {
  line: SalaryLine; status: "Réel" | "Estimé" | "À vérifier" | "Incomplet";
  onss: number | null; onssBadge: SourceBadge | null; taxable: number | null;
  withholding: number | null; withholdingBadge: SourceBadge | null; includesCsss: boolean;
  theoretical: number | null; theoreticalMissing: string[];
  gap: number | null; unexplained: boolean; notes: string[];
  countsAsPaid: boolean;  // compte dans « précompte payé » (fiche de paie, ou estimation confirmée par vous)
};

/** `h` : situation familiale ; null = inconnue ici, pas de contrôle du précompte (un écart serait faux). */
export function estimateLine(line: SalaryLine, params: TaxParam[], year: number, h?: Household | null): MonthEstimate {
  const notes: string[] = []; const ps = line.payslip;
  if (line.gross == null) return { line, status: "Incomplet", onss: null, onssBadge: null, taxable: null, withholding: null, withholdingBadge: null, includesCsss: false,
    theoretical: null, theoreticalMissing: [], gap: null, unexplained: false, notes: ["Brut mensuel non saisi"], countsAsPaid: false };
  let onss: number | null = ps?.onss ?? null; let onssBadge: SourceBadge | null = onss != null ? "Fiche de paie" : null;
  if (onss == null) {
    if (STANDARD_ONSS.includes(line.kind)) {
      const rate = getParam(params, "ssc.employee.rate", year);
      if (rate.ok) { onss = r2(line.gross * rate.value / 100); onssBadge = "Calculé"; } else notes.push(rate.reason);
    } else notes.push(`${KIND_LABEL[line.kind]} : cotisations ONSS particulières — saisissez la fiche de paie pour un montant exact.`);
  }
  const bik = ps?.benefitsInKind ?? line.benefitsInKind ?? 0;
  const taxable = onss != null ? r2(line.gross - onss + bik) : null;
  let withholding: number | null = null; let withholdingBadge: SourceBadge | null = null; let includesCsss = false;
  if (ps?.withholding != null) { withholding = ps.withholding; withholdingBadge = "Fiche de paie"; }
  else if (onss != null && line.net != null) {
    const csss = ps?.csss ?? null; includesCsss = csss == null;
    withholding = r2(line.gross - onss - (csss ?? 0) - (ps?.otherDeductions ?? 0) + (ps?.netAllowances ?? 0) - line.net);
    withholdingBadge = "Estimé";
    if (withholding < 0) notes.push("Net supérieur au brut moins l'ONSS : indemnités nettes non saisies ?");
  } else if (line.net == null) notes.push("Net perçu non saisi");
  const th = taxable != null && line.kind === "normal" && h !== null ? theoreticalWithholding(line, params, year, h) : { value: null, csss: null, missing: line.kind === "normal" ? [] : ["Précompte théorique calculé pour les mois normaux uniquement (taux exceptionnels sinon)"] };
  let gap: number | null = null;
  if (withholding != null && th.value != null) {
    gap = r2(withholding - th.value - (includesCsss ? th.csss ?? 0 : 0));
    if (includesCsss) notes.push("L'estimation inclut la cotisation spéciale de sécurité sociale (CSSS).");
  }
  const unexplained = gap != null && Math.abs(gap) > RECONCILE_TOLERANCE;
  const real = ps?.withholding != null && ps?.onss != null;
  const status = real ? "Réel" : notes.some((n) => n.includes("ONSS particulières")) ? "À vérifier" : withholding != null ? "Estimé" : "Incomplet";
  return { line, status, onss, onssBadge, taxable, withholding, withholdingBadge, includesCsss, theoretical: th.value, theoreticalMissing: th.missing,
    gap, unexplained, notes, countsAsPaid: withholdingBadge === "Fiche de paie" || (withholdingBadge === "Estimé" && line.useEstimate) };
}

/** Causes probables d'un écart (liste de contrôle affichée à côté de l'« Écart non expliqué »). */
export const GAP_CHECKLIST = [
  "Cotisation spéciale de sécurité sociale (CSSS) retenue sur le net",
  "Chèques-repas : part personnelle retenue",
  "Assurance groupe, hospitalisation ou pension complémentaire (retenue personnelle)",
  "Avantage de toute nature (voiture, GSM, PC) ajouté à l'imposable",
  "Indemnités nettes (télétravail, déplacements) versées avec le salaire",
  "Réductions pour enfants à charge ou situation familiale dans le calcul de l'employeur",
  "Mois partiel, saisie sur salaire ou avance",
];

/** Cumul de l'année par personne (pour la fiche fiscale). Seuls les montants qui comptent comme payés entrent dans le précompte. */
export function yearToDate(lines: SalaryLine[], params: TaxParam[], year: number, person: number, h?: Household | null) {
  const est = lines.filter((l) => l.person === person).map((l) => estimateLine(l, params, year, h));
  const months = new Set(est.filter((e) => e.line.kind === "normal" && e.line.gross != null).map((e) => e.line.month));
  const s = (f: (e: MonthEstimate) => number | null) => r2(est.reduce((a, e) => a + (f(e) ?? 0), 0));
  const incomplete = est.filter((e) => e.taxable == null).length;
  const unconfirmed = est.filter((e) => e.withholding != null && !e.countsAsPaid).length;
  return { estimates: est, monthsCovered: months.size, gross: s((e) => e.line.gross), onss: incomplete ? null : s((e) => e.onss),
    taxable: incomplete ? null : s((e) => e.taxable), withholdingPaid: s((e) => (e.countsAsPaid ? e.withholding : null)), unconfirmed, incomplete,
    unexplained: est.filter((e) => e.unexplained).length };
}

/** Lignes de catégorie → fiscalité : suggestion (une seule fois) d'après le nom ; conditions toujours « À vérifier ». */
const CAT_RULES: { re: RegExp; link: Exclude<Ledger["categoryLinks"][string], "dismissed">; label: string; question: string }[] = [
  { re: /crèche|creche|garde|kinderopvang|accueil extra|stage.*enfant/i, link: "childcare", label: "Frais de garde d'enfants", question: "Cette catégorie semble être des frais de garde déductibles. Lier à Fiscalité ?" },
  { re: /\bdons?\b|giften|charit/i, link: "gifts", label: "Libéralités (dons)", question: "Cette catégorie semble être des dons. Lier à Fiscalité ?" },
  { re: /épargne.?pension|epargne.?pension|pensioensparen/i, link: "pension_savings", label: "Épargne-pension", question: "Cette catégorie semble être de l'épargne-pension. Lier à Fiscalité ?" },
  { re: /loyer.*per[çc]u|huur.*ontvang/i, link: "rent_received", label: "Loyers perçus", question: "Cette catégorie semble être des loyers perçus. Lier à Fiscalité ?" },
  { re: /intér[eê]ts|interest|intrest/i, link: "interest", label: "Intérêts", question: "Cette catégorie semble être des intérêts. Lier à Fiscalité ?" },
];
export const LINK_LABEL: Record<string, string> = Object.fromEntries(CAT_RULES.map((r) => [r.link, r.label]));
export function categorySuggestions(cats: { name: string; group: string }[], links: Ledger["categoryLinks"]) {
  return cats.flatMap((c) => { if (links[c.name]) return []; const r = CAT_RULES.find((x) => x.re.test(c.name)); return r ? [{ category: c.name, group: c.group, link: r.link, label: r.label, question: r.question }] : []; });
}
export function linkedCategoryTotals(entries: { year: number; category: string; amount: number }[], links: Ledger["categoryLinks"], year: number) {
  const out: Record<string, { amount: number; categories: string[] }> = {};
  for (const [cat, link] of Object.entries(links)) {
    if (link === "dismissed") continue;
    const amount = r2(entries.filter((e) => e.year === year && e.category === cat).reduce((a, e) => a + e.amount, 0));
    out[link] = { amount: r2((out[link]?.amount ?? 0) + amount), categories: [...(out[link]?.categories ?? []), cat] };
  }
  return out;
}

const SALARY_RE = /salaire|salary|\bloon\b|wedde|traitement|rémunération|remuneration/i;
/** Catégorie de revenus traitée comme salaire : choisie par vous, ou reconnue au nom (tant que vous n'avez rien choisi). */
export function salaryPersonOf(ledger: Ledger | null, category: string): number | null {
  const set = ledger?.salaryCategories ?? [];
  if (set.length) return set.find((x) => x.category === category)?.person ?? null;
  return SALARY_RE.test(category) ? 0 : null;
}
export const lineId = (month: number, person: number) => `${month}-${person}`;
export const emptyLedger = (): Ledger => ({ lines: [], salaryCategories: [], form28110: {}, pay: {}, categoryLinks: {} });

/** Montants à reporter dans la fiche fiscale (personne `person`), de sorte que la projection annuelle du moteur
 *  (montant × 12 / mois couverts) donne : mois normaux projetés sur 12 + mois particuliers comptés UNE fois.
 *  → montant reporté = Σ mois normaux + Σ mois particuliers × m / 12 (m = mois normaux saisis). null si rien d'exploitable. */
export type SalarySummary = { monthsCovered: number; grossTaxable: number | null; socialContrib: number | null; withholding: number | null; pendingWithholding: boolean;
  /** année complétée par « Votre salaire » (calculée, pas une fiche 281.10) */ estimated?: boolean; csss?: number; benefits?: number; workBonusA?: number; workBonusB?: number; thirteenth?: number; holidayPay?: number };
/** L'année pour la fiche fiscale : complétée par « Votre salaire » s'il est renseigné, sinon les seuls mois saisis. */
export function salarySummary(ledger: Ledger, params: TaxParam[], year: number, person: number, profile: TaxProfile | null): SalarySummary | null {
  const pay = ledger.pay?.[String(person)]; const r = pay ? yearPay(ledger.lines, pay, householdOf(profile ?? emptyProfile(), person, pay), params, year, person) : null; if (!r?.ok) return profileFromSalary(ledger.lines, params, year, person);
  const { total: t, rows, bonusA, bonusB } = r.year; const of = (k: PayKind) => rows.find((x) => x.kind === k)?.gross;
  return { monthsCovered: 12, grossTaxable: r2(t.gross + t.benefits), socialContrib: t.onss, withholding: t.withholding, pendingWithholding: false, estimated: true, csss: t.csss, benefits: t.benefits, workBonusA: bonusA, workBonusB: bonusB, thirteenth: of("treizieme"), holidayPay: of("pecule") };
}
export function profileFromSalary(lines: SalaryLine[], params: TaxParam[], year: number, person: number) {
  const est = lines.filter((l) => l.person === person && l.gross != null).map((l) => estimateLine(l, params, year));
  const normal = est.filter((e) => e.line.kind === "normal"); const special = est.filter((e) => e.line.kind !== "normal");
  const m = new Set(normal.map((e) => e.line.month)).size;
  if (m === 0) return null;
  const k = m / 12;
  const sum = (xs: MonthEstimate[], f: (e: MonthEstimate) => number | null) => xs.some((e) => f(e) == null) ? null : xs.reduce((a, e) => a + (f(e) ?? 0), 0);
  const comb = (f: (e: MonthEstimate) => number | null) => { const a = sum(normal, f), b = sum(special, f); return a == null || b == null ? null : r2(a + b * k); };
  const paidAll = est.every((e) => e.countsAsPaid);
  return {
    monthsCovered: m,
    grossTaxable: comb((e) => e.line.gross! + (e.line.payslip?.benefitsInKind ?? e.line.benefitsInKind ?? 0)),
    socialContrib: comb((e) => e.onss),
    // Précompte : seulement si chaque mois compte comme payé (fiche de paie ou estimation confirmée) — sinon laissé vide, signalé
    withholding: paidAll ? comb((e) => e.withholding) : null,
    pendingWithholding: !paidAll,
  };
}
