// Moteur fiscal : service PUR et déterministe. Entrées : profil fiscal, paramètres versionnés,
// données des autres modules (placements, dettes, budget). Sortie : chaque montant avec sa trace
// (données d'entrée → règle → paramètres → résultat). Aucun taux ni plafond codé ici : tout vient
// de TaxParameter. Un paramètre absent n'est jamais remplacé en silence : la ligne concernée est
// marquée « manquant » et l'estimation est signalée comme incomplète.
//
// Simplifications assumées (affichées dans l'interface, section « Limites du calcul ») :
//  - la répartition fédéral / régional de l'impôt n'est pas recalculée : en Flandre, les
//    additionnels régionaux sont neutres pour le contribuable salarié sans réduction régionale ;
//  - les réductions pour revenus de remplacement, le crédit d'impôt remboursable pour enfants,
//    le bonus logement et la cotisation spéciale de sécurité sociale définitive ne sont pas estimés
//    (paramètres non confirmés) : ils sont signalés quand ils s'appliquent ;
//  - revenus imposés distinctement (arriérés, indemnité de départ) : taux moyen estimé de l'année.
import type { TaxParam } from "@/lib/tax/params";
import { isJoint, type TaxProfile, type Person, type Dependant } from "@/lib/tax/profile";
import { scale } from "@/lib/tax/scale";

export type LineStatus = "saisi" | "repris" | "calcule" | "estime" | "a_verifier" | "manquant" | "provisoire";
export const STATUS_LABEL: Record<LineStatus, string> = {
  saisi: "Saisi", repris: "Repris", calcule: "Calculé", estime: "Estimé", a_verifier: "À vérifier", manquant: "Manquant", provisoire: "Provisoire",
};
export type TraceInput = { label: string; value: number | string | null; source: string };
export type UsedParam = { key: string; label: string; value: number | null; status: string; sourceLabel: string; sourceUrl: string; checkedAt: string | null; provisional: boolean };
export type Line = {
  id: string; section: "revenus" | "deductions" | "placements" | "autres" | "calcul";
  label: string; amount: number | null; status: LineStatus;
  treatment: string;                 // traitement fiscal en clair
  source: string;                    // module ou saisie d'origine
  rule: string;                      // calcul appliqué
  inputs: TraceInput[]; params: UsedParam[]; person?: number; note?: string;
};

export type AppTaxData = {
  // Placements (calculés par lib/belgianTax.ts — source unique)
  pensionSavingsFromInvestments: number | null;   // versements épargne-pension de l'année (personne 1)
  dividends: { gross: number; withheld: number; recoverable: number | null; reason?: string } | null;
  regulatedInterest: { holder: string; gross: number; exempt: number; taxable: number; withheld: number }[];
  // épargne réglementée saisie mais paramètre de l'année absent (non répartie par personne)
  regulatedInterestMissing?: { gross: number; withheld: number; reason?: string } | null;
  otherInterest: { gross: number; withheld: number } | null;
  tob: { paid: number } | null;
  reynders: number | null;
  cgt: { estimatedTax: number | null; withheld: number; net: number; exemption: number | null; unusedExemption: number | null; ratePct: number | null; reason?: string; incomplete?: string[] } | null;
  unrealizedGain: number | null;                  // plus-value latente approximative (valeur − prix d'acquisition)
  securitiesAccountValue: number | null;          // approximation de la valeur moyenne (taxe sur comptes-titres)
  employerEquity: { recognized: number; estimated: number; payrollWithheld: number } | null;
  // Dettes : intérêts et capital remboursés dans l'année par prêt
  loans: { debtId: string; label: string; type: string; startYear: number; interest: number; capital: number }[];
  // Budget : dépenses annuelles par catégorie (estimation indicative des taxes indirectes)
  expensesByCategory: Record<string, number>;
  // Mois de l'année avec transactions soumises à la TOB (cash-flow)
  tobByMonth: number[];
};
export const emptyAppData = (): AppTaxData => ({
  pensionSavingsFromInvestments: null, dividends: null, regulatedInterest: [], otherInterest: null, tob: null, reynders: null, cgt: null,
  securitiesAccountValue: null, unrealizedGain: null, employerEquity: null, loans: [], expensesByCategory: {}, tobByMonth: Array(12).fill(0),
});

export type PersonResult = {
  label: string; factor: number; gross: number | null; ssc: number | null; profCosts: number | null; profCostsMethod: "forfait" | "reels" | null;
  netProfessional: number; realEstate: number; replacement: number; other: number; quotientIn: number; taxable: number;
  scaleTax: number; tfs: number; tfsReduction: number; basicTax: number; reductions: number; workBonus: number; afterReductions: number;
  separate: number; municipal: number | null; total: number; marginalBracketPct: number | null;
};
export type TaxResult = {
  incomeYear: number; assessmentYear: number; joint: boolean | null; complete: boolean; provisional: boolean;
  persons: PersonResult[]; lines: Line[];
  ipp: { total: number; credits: number; result: number; municipalMissing: boolean };
  burden: { key: string; label: string; amount: number; status: LineStatus }[];
  totalBurden: number; grossIncome: number; averageRate: number | null; marginalRate: number | null; netDisposable: number;
  alreadyPaid: number; stillDue: number;
  waterfall: { label: string; value: number; kind: "start" | "minus" | "plus" | "subtotal" | "end" }[];
  monthly: { month: number; paid: number; projected: number }[];
  warnings: { text: string; step?: string }[];
  params: UsedParam[]; toCheck: number; missingParams: string[];
  assessmentBy: string | null;
};

// ───────────────────────── Paramètres ─────────────────────────
class Params {
  used = new Map<string, UsedParam>();
  missing = new Set<string>();
  provisional = false;
  constructor(private list: TaxParam[], private year: number, private allowProvisional: boolean) {}
  get(key: string, region = ""): { v: number | null; p: UsedParam | null } {
    const find = (y: number) => this.list.find((x) => x.key === key && x.incomeYear === y && (x.region ?? "") === region && (((x as any).municipality ?? "") === ""));
    let p = find(this.year); let prov = false;
    if ((!p || p.value == null) && this.allowProvisional) {
      const prev = find(this.year - 1);
      if (prev && prev.value != null) { p = prev; prov = true; this.provisional = true; }
    }
    if (!p) { this.missing.add(key); return { v: null, p: null }; }
    const up: UsedParam = { key, label: p.label, value: p.value, status: prov ? "provisional" : p.status, sourceLabel: p.sourceLabel, sourceUrl: p.sourceUrl, checkedAt: p.checkedAt, provisional: prov };
    this.used.set(key + region, up);
    if (p.value == null) this.missing.add(key);
    return { v: p.value, p: up };
  }
}
const ps = (...xs: ({ p: UsedParam | null })[]) => xs.map((x) => x.p).filter((x): x is UsedParam => !!x);
const statusOf = (params: UsedParam[], base: LineStatus): LineStatus =>
  params.some((p) => p.value == null) ? "manquant" : params.some((p) => p.provisional) ? "provisoire" : params.some((p) => p.status !== "checked") && base === "calcule" ? "a_verifier" : base;
const r2 = (v: number) => Math.round(v * 100) / 100;
const sum = (xs: (number | null | undefined)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);

export { scale } from "@/lib/tax/scale";
export function marginalBracket(amount: number, br: number[], rates: number[]): number {
  for (let i = 0; i < br.length; i++) if (amount <= br[i]) return rates[i];
  return rates[rates.length - 1];
}

/** Supplément de quotité exemptée pour n enfants (total, paramètres 1..4 + par enfant au-delà). */
function childSupplement(n: number, P: Params): { v: number | null; used: UsedParam[] } {
  if (n <= 0) return { v: 0, used: [] };
  const c = [P.get("ipp.tfs.child1"), P.get("ipp.tfs.child2"), P.get("ipp.tfs.child3"), P.get("ipp.tfs.child4")];
  const extra = P.get("ipp.tfs.child_extra");
  const used = ps(...c, extra);
  const whole = Math.floor(n);
  const at = (k: number): number | null => {
    if (k <= 0) return 0;
    if (k <= 4) return c[k - 1].v;
    return c[3].v == null || extra.v == null ? null : c[3].v + (k - 4) * extra.v;
  };
  const a = at(whole), b = at(whole + 1);
  if (a == null || (n !== whole && b == null)) return { v: null, used };
  // fraction = enfants en coparentage (moitié de l'augmentation qu'ils apportent)
  return { v: a + (n - whole) * ((b ?? a) - a), used };
}

function annualFactor(profile: TaxProfile, person: Person): number {
  const m = person.employee?.monthsCovered;
  return profile.annualize && m != null && m >= 1 && m < 12 ? 12 / m : 1;
}

// ───────────────────────── Calcul ─────────────────────────
export function computeTax(profile: TaxProfile, params: TaxParam[], incomeYear: number, app: AppTaxData, opts: { skipMarginal?: boolean } = {}): TaxResult {
  const P = new Params(params, incomeYear, profile.allowProvisional);
  const lines: Line[] = [];
  const warnings: { text: string; step?: string }[] = [];
  const region = profile.region ?? "";
  const joint = isJoint(profile);
  if (joint == null && profile.persons.length === 2) warnings.push({ text: "Imposition commune ou distincte incertaine : complétez l'état civil.", step: "situation" });
  if (profile.marital === "married" || profile.marital === "legal_cohab") {
    if (profile.persons.length < 2) warnings.push({ text: "Marié(e) ou cohabitant(e) légal(e) : ajoutez votre partenaire pour une imposition commune correcte.", step: "situation" });
  }
  const isJointCalc = joint === true;

  // Barème
  const br = [P.get("ipp.bracket1.upper"), P.get("ipp.bracket2.upper"), P.get("ipp.bracket3.upper")];
  const rt = [P.get("ipp.rate1"), P.get("ipp.rate2"), P.get("ipp.rate3"), P.get("ipp.rate4")];
  const scaleParams = ps(...br, ...rt);
  const brV = br.map((x) => x.v), rtV = rt.map((x) => x.v);
  const scaleOk = !brV.some((x) => x == null) && !rtV.some((x) => x == null);
  if (!scaleOk) warnings.push({ text: "Barème de l'impôt incomplet pour cette année : impôt non calculable." });
  const tax = (x: number) => scale(Math.max(x, 0), brV, rtV) ?? 0;

  // ── 1. Revenus professionnels par personne
  const pr: PersonResult[] = profile.persons.map((person, i) => {
    const f = annualFactor(profile, person);
    const who = profile.persons.length > 1 ? ` — ${person.label}` : "";
    const e = person.employee;
    let gross: number | null = null, ssc: number | null = null, costs: number | null = null, method: "forfait" | "reels" | null = null;
    let netProf = 0;
    if (e) {
      if (e.grossTaxable == null) {
        lines.push({ id: `gross${i}`, section: "revenus", label: `Rémunérations brutes${who}`, amount: null, status: "manquant", treatment: "Imposable au barème", source: "Profil fiscal", rule: "Montant de la fiche 281.10 ou cumul des fiches de paie.", inputs: [], params: [], person: i });
      } else {
        gross = e.grossTaxable * f;
        lines.push({ id: `gross${i}`, section: "revenus", label: `Rémunérations brutes imposables${who}`, amount: r2(gross), status: f !== 1 ? "estime" : "saisi",
          treatment: "Imposable au barème progressif (après cotisations et frais professionnels)", source: "Profil fiscal (fiche 281.10 ou fiches de paie)",
          rule: f !== 1 ? `Montant saisi × 12 / ${e.monthsCovered} mois (projection annuelle)` : "Montant saisi",
          inputs: [{ label: "Montant saisi", value: e.grossTaxable, source: "Profil fiscal" }, ...(f !== 1 ? [{ label: "Mois couverts", value: e.monthsCovered ?? null, source: "Profil fiscal" }] : []),
            ...(e.benefitsIncluded != null ? [{ label: "dont avantages de toute nature", value: e.benefitsIncluded, source: "Profil fiscal" }] : [])],
          params: [], person: i });
        const sscRate = P.get("ssc.employee.rate");
        if (e.socialContrib != null) {
          ssc = e.socialContrib * f;
          lines.push({ id: `ssc${i}`, section: "revenus", label: `Cotisations sociales personnelles (ONSS)${who}`, amount: r2(ssc), status: f !== 1 ? "estime" : "saisi", treatment: "Déduites du brut imposable", source: "Profil fiscal", rule: f !== 1 ? "Montant saisi projeté sur 12 mois" : "Montant saisi", inputs: [{ label: "Montant saisi", value: e.socialContrib, source: "Profil fiscal" }], params: [], person: i });
        } else if (sscRate.v != null) {
          const base = Math.max(gross - (e.benefitsIncluded ?? 0) * f, 0);
          ssc = base * sscRate.v / 100;
          lines.push({ id: `ssc${i}`, section: "revenus", label: `Cotisations sociales personnelles (ONSS)${who}`, amount: r2(ssc), status: "estime", treatment: "Déduites du brut imposable", source: "Calcul (montant retenu non saisi)", rule: "(brut − avantages de toute nature) × taux ONSS. Le bonus à l'emploi social n'est pas déduit : saisissez le montant retenu pour plus de précision.", inputs: [{ label: "Base", value: r2(base), source: "Profil fiscal" }], params: ps(sscRate), person: i });
        } else {
          lines.push({ id: `ssc${i}`, section: "revenus", label: `Cotisations sociales personnelles (ONSS)${who}`, amount: null, status: "manquant", treatment: "Déduites du brut imposable", source: "—", rule: "Montant non saisi et taux absent.", inputs: [], params: ps(sscRate), person: i });
        }
        const afterSsc = gross - (ssc ?? 0);
        const fRate = P.get("ipp.profcosts.rate"), fMax = P.get("ipp.profcosts.max");
        const forfait = fRate.v != null && fMax.v != null ? Math.min(afterSsc * fRate.v / 100, fMax.v) : null;
        if (e.actualCosts != null && (forfait == null || e.actualCosts > forfait)) { costs = e.actualCosts; method = "reels"; }
        else if (forfait != null) { costs = forfait; method = "forfait"; }
        lines.push({ id: `costs${i}`, section: "revenus", label: `Frais professionnels${who}`, amount: costs == null ? null : r2(costs),
          status: costs == null ? "manquant" : method === "reels" ? "saisi" : statusOf(ps(fRate, fMax), "calcule"),
          treatment: method === "reels" ? "Frais réels (à prouver)" : "Forfait légal", source: method === "reels" ? "Profil fiscal" : "Calcul",
          rule: `Forfait = min(${fRate.v ?? "?"} % × (brut − cotisations), ${fMax.v ?? "?"} €)${e.actualCosts != null ? ` ; frais réels saisis : ${e.actualCosts} € → le montant le plus élevé est retenu` : ""}`,
          inputs: [{ label: "Brut − cotisations", value: r2(afterSsc), source: "Calcul" }, ...(forfait != null ? [{ label: "Forfait", value: r2(forfait), source: "Calcul" }] : [])],
          params: ps(fRate, fMax), person: i });
        netProf += afterSsc - (costs ?? 0);
      }
      // Revenus exonérés : contrôle des plafonds
      checkExempt(e, P, lines, i, who, f);
      if ((e.arrears ?? 0) + (e.severance ?? 0) > 0) {
        lines.push({ id: `sep${i}`, section: "revenus", label: `Arriérés et indemnités de départ${who}`, amount: r2((e.arrears ?? 0) + (e.severance ?? 0)), status: "saisi", treatment: "Imposés distinctement (taux moyen)", source: "Profil fiscal", rule: "Hors barème : imposés au taux moyen estimé de l'année.", inputs: [], params: [], person: i });
      }
    }
    // Indépendant
    const se = person.selfEmployed;
    if (se) {
      let sscSe = se.socialContrib;
      const r1 = P.get("ssc.selfemployed.rate1"), l1 = P.get("ssc.selfemployed.limit1"), r2p = P.get("ssc.selfemployed.rate2"), l2 = P.get("ssc.selfemployed.limit2");
      let sscStatus: LineStatus = "saisi";
      if (sscSe == null && se.netProfit != null && r1.v != null && l1.v != null && r2p.v != null && l2.v != null) {
        const base = Math.max(se.netProfit, 0); // approximation : base = bénéfice net
        sscSe = Math.min(base, l1.v) * r1.v / 100 + Math.max(Math.min(base, l2.v) - l1.v, 0) * r2p.v / 100;
        sscStatus = "estime";
      }
      if (se.netProfit == null) lines.push({ id: `se${i}`, section: "revenus", label: `Bénéfice net d'indépendant${who}`, amount: null, status: "manquant", treatment: "Imposable au barème", source: "Profil fiscal", rule: "", inputs: [], params: [], person: i });
      else {
        const np = se.netProfit - (sscSe ?? 0) - (se.vapz ?? 0);
        netProf += np;
        lines.push({ id: `se${i}`, section: "revenus", label: `Revenu net d'indépendant${who}`, amount: r2(np), status: "saisi", treatment: "Imposable au barème (cotisations sociales et PLCI déductibles)", source: "Profil fiscal (fiche 281.20 ou comptabilité)", rule: "Bénéfice net − cotisations sociales − PLCI", inputs: [{ label: "Bénéfice net", value: se.netProfit, source: "Profil fiscal" }, { label: "PLCI", value: se.vapz, source: "Profil fiscal" }], params: [], person: i });
        lines.push({ id: `sscse${i}`, section: "revenus", label: `Cotisations sociales d'indépendant${who}`, amount: sscSe == null ? null : r2(sscSe), status: sscSe == null ? "manquant" : sscStatus, treatment: "Déductibles", source: sscStatus === "estime" ? "Calcul (base = bénéfice net, approximation)" : "Profil fiscal", rule: "Tranches de cotisation paramétrées", inputs: [], params: sscStatus === "estime" ? ps(r1, l1, r2p, l2) : [], person: i });
      }
    }
    // Revenus de remplacement
    const rep = person.replacement;
    const replacement = rep ? sum([rep.unemployment, rep.sickness, rep.pension]) : 0;
    if (replacement > 0) {
      lines.push({ id: `rep${i}`, section: "revenus", label: `Revenus de remplacement${who}`, amount: r2(replacement), status: "saisi", treatment: "Imposables ; réduction d'impôt spécifique NON estimée", source: "Profil fiscal", rule: "Ajoutés au revenu imposable.", inputs: [], params: [], person: i, note: "La réduction pour revenus de remplacement dépend de paramètres non confirmés : l'impôt est surestimé." });
      warnings.push({ text: `Revenus de remplacement${who} : la réduction d'impôt correspondante n'est pas estimée (impôt surestimé).`, step: "revenus" });
    }
    const oi = person.otherIncome;
    const other = oi ? sum([oi.sideActivity]) : 0;
    if (other > 0) lines.push({ id: `side${i}`, section: "revenus", label: `Activités complémentaires${who}`, amount: r2(other), status: "estime", treatment: "Ajoutées au revenu imposable (régimes particuliers non modélisés)", source: "Profil fiscal", rule: "Approximation prudente : imposées au barème.", inputs: [], params: [], person: i });
    if ((oi?.copyright ?? 0) > 0) lines.push({ id: `copy${i}`, section: "revenus", label: `Droits d'auteur${who}`, amount: r2(oi!.copyright!), status: "saisi", treatment: "Précompte mobilier libératoire (hors barème)", source: "Profil fiscal", rule: "Non ajoutés au barème ; impôt retenu à la source.", inputs: [], params: [], person: i });
    if ((oi?.maintenanceReceived ?? 0) > 0) {
      const mr = P.get("maintenance.received.taxable_pct");
      warnings.push({ text: `Rentes alimentaires reçues${who} : part imposable ${mr.v == null ? "non paramétrée — non incluses" : "incluse"}.`, step: "revenus" });
    }
    return { label: person.label, factor: f, gross, ssc, profCosts: costs, profCostsMethod: method, netProfessional: netProf, realEstate: 0, replacement, other,
      quotientIn: 0, taxable: 0, scaleTax: 0, tfs: 0, tfsReduction: 0, basicTax: 0, reductions: 0, workBonus: 0, afterReductions: 0, separate: 0, municipal: null, total: 0, marginalBracketPct: null };
  });

  // ── 1b. Revenus immobiliers
  const idx = P.get("realestate.ki_index"), reval = P.get("realestate.revaluation_pct"), rentCosts = P.get("realestate.rent_costs_pct");
  let realEstateTotal = 0;
  profile.properties.forEach((prop, k) => {
    const share = (prop.sharePct ?? 100) / 100;
    if (prop.use === "own_home") {
      lines.push({ id: `re${k}`, section: "revenus", label: `${prop.label || "Habitation propre"} (habitation propre)`, amount: 0, status: "calcule", treatment: "Exonérée à l'impôt des personnes physiques", source: "Profil fiscal", rule: "Le revenu cadastral de l'habitation propre n'est pas imposé.", inputs: [{ label: "Revenu cadastral", value: prop.cadastralIncome, source: "Profil fiscal" }], params: [] });
      return;
    }
    if (prop.cadastralIncome == null || idx.v == null || reval.v == null) {
      lines.push({ id: `re${k}`, section: "revenus", label: prop.label || "Bien immobilier", amount: null, status: "manquant", treatment: "Revenu immobilier imposable", source: "Profil fiscal", rule: prop.cadastralIncome == null ? "Revenu cadastral non saisi." : "Paramètre manquant.", inputs: [], params: ps(idx, reval) });
      warnings.push({ text: `Revenu immobilier « ${prop.label || "bien"} » non calculé.`, step: "immobilier" });
      return;
    }
    const kiIdx = prop.cadastralIncome * idx.v;
    let v = kiIdx * (1 + reval.v / 100) * share; let rule = "RC × indexation × (1 + majoration) × quote-part";
    let used = ps(idx, reval);
    if (prop.use === "rented_professional") {
      if (prop.rentReceived == null || rentCosts.v == null) { v = NaN; }
      else { v = Math.max(prop.rentReceived * (1 - rentCosts.v / 100), kiIdx * (1 + reval.v / 100)) * share; rule = "max(loyer − frais forfaitaires, RC revalorisé) × quote-part (plafond des frais non appliqué)"; used = ps(idx, reval, rentCosts); }
    }
    // intérêts d'emprunts liés à ce bien : déductibles des revenus immobiliers (limités à ceux-ci)
    const interest = profile.mortgages.filter((m) => m.propertyIndex === k).reduce((a, m) => a + (m.interestPaid ?? 0), 0);
    if (Number.isNaN(v)) {
      lines.push({ id: `re${k}`, section: "revenus", label: prop.label || "Bien loué", amount: null, status: "manquant", treatment: "Revenu immobilier imposable", source: "Profil fiscal", rule: "Loyer non saisi.", inputs: [], params: used });
      return;
    }
    const net = Math.max(v - interest, 0);
    realEstateTotal += net;
    lines.push({ id: `re${k}`, section: "revenus", label: prop.label || "Bien immobilier", amount: r2(net), status: statusOf(used, "calcule"), treatment: "Revenu immobilier imposable au barème", source: "Profil fiscal", rule: rule + (interest ? " − intérêts d'emprunt (plafonnés au revenu du bien)" : ""),
      inputs: [{ label: "Revenu cadastral", value: prop.cadastralIncome, source: "Profil fiscal" }, { label: "Quote-part", value: `${prop.sharePct ?? 100} %`, source: "Profil fiscal" }, ...(interest ? [{ label: "Intérêts déduits", value: r2(Math.min(interest, v)), source: "Profil fiscal / Dettes" }] : [])], params: used });
  });
  // répartition : imposition commune → moitié chacun ; sinon personne 1
  if (pr.length === 2) { pr[0].realEstate = realEstateTotal / 2; pr[1].realEstate = realEstateTotal / 2; } else pr[0].realEstate = realEstateTotal;

  // Rentes alimentaires payées
  const mp = P.get("maintenance.paid.deductible_pct");
  const maintDeduct = profile.persons.map((p) => (p.deductions.maintenancePaid ?? 0) > 0 && mp.v != null ? p.deductions.maintenancePaid! * mp.v / 100 : 0);
  profile.persons.forEach((p, i) => {
    if ((p.deductions.maintenancePaid ?? 0) > 0) lines.push({ id: `maint${i}`, section: "deductions", label: `Rentes alimentaires payées${pr.length > 1 ? ` — ${p.label}` : ""}`, amount: mp.v == null ? null : r2(maintDeduct[i]), status: statusOf(ps(mp), "calcule"), treatment: "Dépense déductible du revenu", source: "Profil fiscal", rule: "Montant payé × part déductible", inputs: [{ label: "Payé", value: p.deductions.maintenancePaid, source: "Profil fiscal" }], params: ps(mp), person: i });
  });

  // ── 2-3. Revenu imposable et quotient conjugal
  pr.forEach((p, i) => { p.taxable = Math.max(p.netProfessional + p.realEstate + p.replacement + p.other - maintDeduct[i], 0); });
  if (isJointCalc && pr.length === 2) {
    const qr = P.get("ipp.quotient.rate"), qm = P.get("ipp.quotient.max");
    const lo = pr[0].netProfessional <= pr[1].netProfessional ? 0 : 1, hi = 1 - lo;
    const total = pr[0].netProfessional + pr[1].netProfessional;
    if (qr.v != null && qm.v != null && total > 0) {
      const q = Math.max(Math.min(total * qr.v / 100 - pr[lo].netProfessional, qm.v), 0);
      if (q > 0 && profile.persons[hi].employee == null && profile.persons[hi].selfEmployed == null) { /* pas de revenu professionnel : rien à transférer */ }
      else if (q > 0) {
        pr[hi].taxable -= q; pr[lo].taxable += q; pr[lo].quotientIn = q; pr[hi].quotientIn = -q;
        lines.push({ id: "quotient", section: "calcul", label: "Quotient conjugal", amount: r2(q), status: statusOf(ps(qr, qm), "calcule"), treatment: `Revenu transféré de ${pr[hi].label} vers ${pr[lo].label}`, source: "Calcul", rule: `min(${qr.v} % × revenus professionnels du couple − revenus du partenaire, ${qm.v} €)`, inputs: [{ label: "Revenus professionnels du couple", value: r2(total), source: "Calcul" }], params: ps(qr, qm) });
      }
    } else if (qr.v == null || qm.v == null) warnings.push({ text: "Quotient conjugal non calculé (paramètre manquant)." });
  }

  // ── 4-5. Barème et quotité exemptée
  const base = P.get("ipp.tfs.base"), disabledP = P.get("ipp.tfs.disabled");
  const ageOf = (d: Dependant) => d.birthYear == null ? null : incomeYear - d.birthYear;
  const maxRes = P.get("ipp.dependant.max_resources_child");
  const eligibleKids = profile.dependants.filter((d) => d.kind === "child").filter((d) => {
    if (d.netResources != null && maxRes.v != null && d.netResources > maxRes.v) { warnings.push({ text: `${d.label || "Enfant"} : ressources au-delà du plafond, pas à charge fiscalement.`, step: "situation" }); return false; }
    return true;
  });
  const kidCount = eligibleKids.reduce((a, d) => a + (d.coParenting ? 0.5 : 1) * (d.disabled ? 2 : 1), 0);
  const kids = childSupplement(kidCount, P);
  const under3 = P.get("ipp.tfs.child_under3");
  const nUnder3 = eligibleKids.filter((d) => { const a = ageOf(d); return a != null && a < 3 && !(d.childcarePaid && d.childcarePaid > 0); }).length;
  const others = profile.dependants.filter((d) => d.kind !== "child");
  const otherP = P.get("ipp.tfs.other_dependant"), parentP = P.get("ipp.tfs.parent66");
  let otherSupp = 0; let otherMissing = false;
  for (const d of others) { const v = d.kind === "parent66" ? parentP.v : otherP.v; if (v == null) otherMissing = true; else otherSupp += v * (d.disabled ? 2 : 1); }
  if (otherMissing) warnings.push({ text: "Autres personnes à charge : supplément non confirmé pour cette année, non inclus (impôt surestimé).", step: "situation" });
  const sp = P.get("ipp.tfs.single_parent");
  const singleParentSupp = !isJointCalc && profile.singleParent && eligibleKids.length > 0 ? sp.v : 0;
  const depSupp = (kids.v ?? 0) + nUnder3 * (under3.v ?? 0) + otherSupp + (singleParentSupp ?? 0);
  if (kids.v == null && kidCount > 0) warnings.push({ text: "Suppléments pour enfants : paramètre manquant." });
  const supHolder = pr.length === 2 && isJointCalc ? (pr[0].taxable >= pr[1].taxable ? 0 : 1) : 0;

  pr.forEach((p, i) => {
    const who = pr.length > 1 ? ` — ${p.label}` : "";
    p.scaleTax = scaleOk ? tax(p.taxable) : 0;
    const tfs = (base.v ?? 0) + (profile.persons[i].disabled && disabledP.v != null ? disabledP.v : 0) + (i === supHolder ? depSupp : 0);
    p.tfs = tfs;
    // quotité exemptée imposée aux taux des tranches en commençant par la plus basse
    p.tfsReduction = scaleOk ? Math.min(tax(tfs), p.scaleTax) : 0;
    p.basicTax = Math.max(p.scaleTax - p.tfsReduction, 0);
    p.marginalBracketPct = scaleOk ? marginalBracket(p.taxable, brV as number[], rtV as number[]) : null;
    lines.push({ id: `taxable${i}`, section: "calcul", label: `Revenu imposable globalement${who}`, amount: r2(p.taxable), status: "calcule", treatment: "Base du barème", source: "Calcul", rule: "Revenus professionnels nets + immobiliers + remplacement + divers − dépenses déductibles ± quotient conjugal", inputs: [{ label: "Professionnels nets", value: r2(p.netProfessional), source: "Calcul" }, { label: "Immobiliers", value: r2(p.realEstate), source: "Calcul" }, { label: "Quotient conjugal", value: r2(p.quotientIn), source: "Calcul" }], params: [], person: i });
    lines.push({ id: `scale${i}`, section: "calcul", label: `Impôt selon le barème${who}`, amount: r2(p.scaleTax), status: statusOf(scaleParams, "calcule"), treatment: "Barème progressif par tranches", source: "Calcul", rule: `Tranches ${brV.map((b) => b ?? "?").join(" / ")} € aux taux ${rtV.map((r) => r ?? "?").join(" / ")} %`, inputs: [{ label: "Revenu imposable", value: r2(p.taxable), source: "Calcul" }], params: scaleParams, person: i });
    const tfsParams: UsedParam[] = [...ps(base)];
    if (profile.persons[i].disabled) tfsParams.push(...ps(disabledP));
    if (i === supHolder) { if (kidCount > 0) tfsParams.push(...kids.used); if (nUnder3) tfsParams.push(...ps(under3)); if (singleParentSupp) tfsParams.push(...ps(sp)); }
    lines.push({ id: `tfs${i}`, section: "calcul", label: `Quotité exemptée d'impôt${who}`, amount: r2(-p.tfsReduction), status: statusOf(tfsParams, "calcule"), treatment: "Réduit l'impôt", source: "Calcul",
      rule: `Quotité de ${r2(tfs)} € imposée aux taux des tranches les plus basses${i === supHolder && depSupp ? ` (dont suppléments personnes à charge ${r2(depSupp)} €)` : ""}${tfs > p.taxable ? " ; quotité supérieure au revenu : l'excédent n'est pas récupéré (crédit d'impôt pour enfants non estimé)" : ""}`,
      inputs: [{ label: "Quotité de base", value: base.v, source: "Paramètre" }, ...(i === supHolder && kidCount ? [{ label: "Enfants à charge (coparentage = ½, handicap = ×2)", value: kidCount, source: "Profil fiscal" }] : [])], params: tfsParams, person: i });
    if (tfs > p.taxable && i === supHolder && kidCount > 0) warnings.push({ text: "Revenu trop faible pour utiliser tout le supplément enfants : le crédit d'impôt remboursable n'est pas estimé." });
  });
  if (base.v == null) warnings.push({ text: "Quotité exemptée de base manquante pour cette année." });

  // ── 6. Réductions d'impôt
  const red = (i: number, id: string, label: string, amount: number | null, used: UsedParam[], rule: string, inputs: TraceInput[], src: string, status?: LineStatus) => {
    lines.push({ id, section: "deductions", label: label + (pr.length > 1 ? ` — ${pr[i].label}` : ""), amount: amount == null ? null : r2(-amount), status: status ?? (amount == null ? "manquant" : statusOf(used, "calcule")), treatment: "Réduction d'impôt", source: src, rule, inputs, params: used, person: i });
    return amount ?? 0;
  };
  profile.persons.forEach((person, i) => {
    const p = pr[i]; const d = person.deductions; let total = 0;
    // Épargne-pension
    const fromInv = i === 0 ? app.pensionSavingsFromInvestments : null;
    const pension = d.pensionSavings ?? fromInv;
    if (pension != null && pension > 0) {
      const regime = d.pensionRegime ?? "30";
      const c = P.get(`pension.ceiling_${regime}`), rr = P.get(`pension.rate_${regime}`);
      const v = c.v != null && rr.v != null ? Math.min(pension, c.v) * rr.v / 100 : null;
      total += red(i, `pension${i}`, `Épargne-pension (régime ${regime} %)`, v, ps(c, rr), `min(versements, plafond) × taux`, [{ label: "Versements de l'année", value: r2(pension), source: d.pensionSavings != null ? "Profil fiscal" : "Repris de Placements" }], d.pensionSavings != null ? "Profil fiscal" : "Placements (épargne-pension)");
    }
    // Épargne à long terme + assurance groupe (cotisations personnelles)
    const lts = sum([d.longTermSavings, d.groupInsuranceOwn]);
    if (lts > 0) {
      const lr = P.get("lts.rate"), lm = P.get("lts.max");
      const v = lr.v != null && lm.v != null ? Math.min(lts, lm.v) * lr.v / 100 : null;
      total += red(i, `lts${i}`, "Épargne à long terme et cotisations personnelles d'assurance groupe", v, ps(lr, lm), "min(primes, plafond de la corbeille) × taux. Le plafond lié au revenu n'est pas appliqué.", [{ label: "Primes", value: lts, source: "Profil fiscal" }], "Profil fiscal");
    }
    // Garde d'enfants (au contribuable qui reçoit les suppléments)
    if (i === supHolder) {
      const cr = P.get("childcare.rate"), cm = P.get("childcare.max_per_day"), ca = P.get("childcare.max_age");
      const kidsCare = profile.dependants.filter((k) => k.kind === "child" && (k.childcarePaid ?? 0) > 0);
      if (kidsCare.length) {
        let eligible = 0; const inputs: TraceInput[] = [];
        for (const k of kidsCare) {
          const age = ageOf(k);
          if (ca.v != null && age != null && age >= ca.v) continue;
          const cap = k.childcareDays != null && cm.v != null ? k.childcareDays * cm.v : null;
          eligible += cap == null ? k.childcarePaid! : Math.min(k.childcarePaid!, cap);
          inputs.push({ label: `${k.label || "Enfant"} : payé / jours`, value: `${k.childcarePaid} € / ${k.childcareDays ?? "?"} j`, source: "Profil fiscal" });
          if (k.childcareDays == null) warnings.push({ text: `Garde d'enfants (${k.label || "enfant"}) : nombre de jours manquant, plafond journalier non appliqué.`, step: "deductions" });
        }
        const v = cr.v != null ? eligible * cr.v / 100 : null;
        total += red(i, `childcare`, "Frais de garde d'enfants", v, ps(cr, cm, ca), "Σ min(montant payé, jours × plafond journalier) × taux", inputs, "Profil fiscal");
      }
    }
    // Libéralités
    if ((d.donations ?? 0) > 0) {
      const gr = P.get("gifts.rate"), gmin = P.get("gifts.min"), gabs = P.get("gifts.max_abs"), gpct = P.get("gifts.max_pct_income");
      let v: number | null = null;
      if (gr.v != null && gmin.v != null) {
        const caps = [d.donations!, gabs.v ?? Infinity, gpct.v != null ? p.taxable * gpct.v / 100 : Infinity];
        v = d.donations! >= gmin.v ? Math.min(...caps) * gr.v / 100 : 0;
      }
      total += red(i, `gifts${i}`, "Libéralités", v, ps(gr, gmin, gabs, gpct), "min(dons, 10 % du revenu, maximum absolu) × taux (minimum par institution)", [{ label: "Dons", value: d.donations, source: "Profil fiscal" }], "Profil fiscal");
    }
    // Titres-services (régional)
    if ((d.serviceVouchers ?? 0) > 0) {
      const sv = region ? P.get(`${region.toLowerCase()}.servicevouchers.rate`, region) : { v: null, p: null };
      const v = sv.v != null ? d.serviceVouchers! * sv.v / 100 : null;
      total += red(i, `sv${i}`, "Titres-services", v, ps(sv), "Montant × taux régional", [{ label: "Achats", value: d.serviceVouchers, source: "Profil fiscal" }], "Profil fiscal");
      if (v == null) warnings.push({ text: `Titres-services : réduction régionale non paramétrée pour ${incomeYear}, non estimée.`, step: "deductions" });
    }
    // Actions de l'employeur avec avantage fiscal (montant saisi)
    if ((d.employerSharesReduction ?? 0) > 0) total += red(i, `empred${i}`, "Réduction pour acquisition d'actions de l'employeur", d.employerSharesReduction, [], "Montant saisi (vérifiez sur votre fiche)", [], "Profil fiscal", "saisi");
    p.reductions = Math.min(total, p.basicTax);
    if (total > p.basicTax + 0.5) warnings.push({ text: `${pr.length > 1 ? p.label + " : " : ""}réductions supérieures à l'impôt ; l'excédent est perdu (sauf crédits remboursables).` });
  });
  // Bonus logement régional (saisi)
  profile.mortgages.forEach((m, k) => {
    const prop = m.propertyIndex != null ? profile.properties[m.propertyIndex] : null;
    if (prop?.use !== "own_home") return;
    if (m.regionalBenefitClaimed != null) {
      pr[0].reductions = Math.min(pr[0].reductions + m.regionalBenefitClaimed, pr[0].basicTax);
      lines.push({ id: `wb${k}`, section: "deductions", label: `Avantage fiscal habitation propre — ${m.label || "prêt"}`, amount: r2(-m.regionalBenefitClaimed), status: "saisi", treatment: "Réduction régionale", source: "Profil fiscal (déclaration précédente)", rule: "Montant saisi.", inputs: [], params: [] });
    } else if (m.contractYear != null && profile.region === "VL") {
      // date de fin du bonus logement flamand : paramètre (vlaanderen.be), jamais codée en dur
      const end = P.get("vl.woonbonus.end_year", "VL");
      const yr: TraceInput = { label: "Année du contrat", value: m.contractYear, source: "Profil fiscal" };
      if (end.v == null) {
        lines.push({ id: `wb${k}`, section: "deductions", label: `Bonus logement flamand — ${m.label || "prêt"}`, amount: null, status: "manquant", treatment: "Réduction régionale", source: "—", rule: "Fin du bonus logement flamand non paramétrée pour cette année : régime du prêt non déterminé.", inputs: [yr], params: ps(end) });
        warnings.push({ text: `Prêt « ${m.label || "hypothécaire"} » : régime du bonus logement flamand non paramétré pour ${incomeYear}, non estimé.`, step: "immobilier" });
      } else if (m.contractYear < end.v) {
        const wb = P.get("vl.woonbonus.amount", "VL");
        lines.push({ id: `wb${k}`, section: "deductions", label: `Bonus logement flamand — ${m.label || "prêt"}`, amount: null, status: "manquant", treatment: `Réduction régionale (prêt conclu avant ${end.v})`, source: "—", rule: "Régime du prêt applicable, montant non paramétré : saisissez l'avantage de votre dernière déclaration.", inputs: [yr], params: ps(wb, end) });
        warnings.push({ text: `Prêt « ${m.label || "hypothécaire"} » antérieur à ${end.v} : un bonus logement flamand peut s'appliquer, non estimé.`, step: "immobilier" });
      } else {
        lines.push({ id: `wb${k}`, section: "deductions", label: `Prêt habitation propre — ${m.label || "prêt"}`, amount: 0, status: statusOf(ps(end), "calcule"), treatment: "Pas d'avantage régional", source: "Profil fiscal", rule: `En Flandre, le bonus logement n'existe plus pour les prêts conclus à partir du 01/01/${end.v}.`, inputs: [yr], params: ps(end) });
      }
    }
  });

  // Bonus à l'emploi fiscal
  profile.persons.forEach((person, i) => {
    const e = person.employee; if (!e || ((e.workBonusA ?? 0) + (e.workBonusB ?? 0)) <= 0) return;
    const ra = P.get("workbonus.fiscal.rate_a"), rb = P.get("workbonus.fiscal.rate_b"), mx = P.get("workbonus.fiscal.max");
    const f = pr[i].factor;
    const v = ra.v != null && rb.v != null && mx.v != null ? Math.min(((e.workBonusA ?? 0) * ra.v + (e.workBonusB ?? 0) * rb.v) / 100 * f, mx.v) : null;
    pr[i].workBonus = Math.min(v ?? 0, Math.max(pr[i].basicTax - pr[i].reductions, 0));
    red(i, `wbonus${i}`, "Bonus à l'emploi fiscal", v, ps(ra, rb, mx), "(volet A × taux A + volet B × taux B), plafonné", [{ label: "Bonus social volet A", value: e.workBonusA, source: "Profil fiscal" }, { label: "Volet B", value: e.workBonusB, source: "Profil fiscal" }], "Profil fiscal");
  });

  // ── 7-8. Revenus distincts et additionnels communaux
  const muni = profile.municipalRate;
  pr.forEach((p, i) => {
    p.afterReductions = Math.max(p.basicTax - p.reductions - p.workBonus, 0);
    const e = profile.persons[i].employee;
    const sepBase = (e?.arrears ?? 0) + (e?.severance ?? 0);
    const avg = p.taxable > 0 ? p.afterReductions / p.taxable : 0;
    p.separate = sepBase * avg;
    if (sepBase > 0) lines.push({ id: `septax${i}`, section: "calcul", label: `Impôt sur revenus imposés distinctement${pr.length > 1 ? ` — ${p.label}` : ""}`, amount: r2(p.separate), status: "estime", treatment: "Taux moyen de l'année (approximation)", source: "Calcul", rule: `Montant × taux moyen (${(avg * 100).toFixed(1)} %)`, inputs: [{ label: "Montant", value: sepBase, source: "Profil fiscal" }], params: [], person: i });
    p.municipal = muni == null ? null : (p.afterReductions + p.separate) * muni / 100;
    p.total = p.afterReductions + p.separate + (p.municipal ?? 0);
  });
  if (muni == null) warnings.push({ text: "Taux additionnel communal non renseigné : additionnels communaux non inclus (impôt sous-estimé).", step: "situation" });
  else lines.push({ id: "municipal", section: "calcul", label: `Additionnels communaux${profile.municipality ? ` (${profile.municipality})` : ""}`, amount: r2(sum(pr.map((p) => p.municipal))), status: "saisi", treatment: "Pourcentage de l'impôt", source: "Profil fiscal (taux de la commune)", rule: `${muni} % × impôt après réductions`, inputs: [{ label: "Taux communal", value: `${muni} %`, source: "Profil fiscal" }], params: [] });

  const ippTotal = sum(pr.map((p) => p.total));

  // ── 9. Précomptes et versements
  const wht = sum(profile.persons.map((p, i) => (p.employee?.withholding ?? 0) * pr[i].factor)) + sum(profile.persons.map((p) => p.replacement?.withholding));
  const prepay = (profile.prepayments ?? 0) + sum(profile.persons.map((p) => p.selfEmployed?.prepayments));
  const divRefund = app.dividends?.recoverable ?? 0;
  const credits = wht + prepay + divRefund;
  profile.persons.forEach((p, i) => {
    if (!p.employee) return;
    lines.push({ id: `wht${i}`, section: "calcul", label: `Précompte professionnel retenu${pr.length > 1 ? ` — ${p.label}` : ""}`, amount: p.employee.withholding == null ? null : r2(-(p.employee.withholding * pr[i].factor)), status: p.employee.withholding == null ? "manquant" : pr[i].factor !== 1 ? "estime" : "saisi", treatment: "Imputé sur l'impôt", source: "Profil fiscal", rule: pr[i].factor !== 1 ? "Montant saisi projeté sur 12 mois" : "Montant saisi", inputs: [], params: [], person: i });
  });
  if (prepay > 0) lines.push({ id: "prepay", section: "calcul", label: "Versements anticipés", amount: r2(-prepay), status: "saisi", treatment: "Imputés sur l'impôt", source: "Profil fiscal", rule: "Montant saisi", inputs: [], params: [] });
  if (app.dividends) lines.push({ id: "divrefund", section: "placements", label: "Récupération du précompte sur dividendes (exonération)", amount: app.dividends.recoverable == null ? null : r2(-app.dividends.recoverable), status: app.dividends.recoverable == null ? "manquant" : "calcule", treatment: "Imputée via la déclaration", source: "Repris de Placements (dividendes)", rule: "min(dividendes d'actions, montant exonéré) × taux du précompte, plafonné au précompte retenu", inputs: [{ label: "Dividendes bruts", value: r2(app.dividends.gross), source: "Placements" }], params: ps(P.get("dividend.exemption"), P.get("dividend.wht_rate")), note: app.dividends.reason });
  // Majoration pour insuffisance de versements anticipés (indépendants)
  const seProfit = sum(profile.persons.map((p) => p.selfEmployed?.netProfit));
  if (seProfit > 0) {
    const inc = P.get("prepayment.increase_rate");
    const seNet = sum(lines.filter((l) => /^se\d/.test(l.id)).map((l) => l.amount));
    const totTaxable = sum(pr.map((p) => p.taxable));
    const share = totTaxable > 0 ? Math.min(Math.max(seNet / totTaxable, 0), 1) : 0;
    const due = Math.max(ippTotal * share - prepay, 0);
    const v = inc.v != null ? due * inc.v / 100 : null;
    lines.push({ id: "increase", section: "calcul", label: "Majoration pour versements anticipés insuffisants", amount: v == null ? null : r2(v), status: v == null ? "manquant" : "estime", treatment: "Supplément d'impôt", source: "Calcul", rule: "Approximation : impôt attribuable à l'activité indépendante non couvert × taux de majoration (sans les bonifications).", inputs: [], params: ps(inc) });
  }
  const increase = lines.find((l) => l.id === "increase")?.amount ?? 0;
  const result = ippTotal + (increase ?? 0) - credits;

  // ── Autres prélèvements
  const burden: TaxResult["burden"] = [];
  const addB = (key: string, label: string, amount: number | null | undefined, status: LineStatus) => { if (amount != null && Math.abs(amount) >= 0.005) burden.push({ key, label, amount: r2(amount), status }); };
  addB("ipp", "Impôt sur les revenus (IPP)", ippTotal + (increase ?? 0), muni == null ? "estime" : "calcule");
  const sscTot = sum(pr.map((p) => p.ssc)) + sum(lines.filter((l) => l.id.startsWith("sscse")).map((l) => l.amount));
  addB("ssc", "Cotisations sociales", sscTot, "calcule");
  const csss = sum(profile.persons.map((p, i) => (p.employee?.csssWithheld ?? 0) * pr[i].factor));
  if (csss > 0) { addB("csss", "Cotisation spéciale sécu", csss, "saisi"); lines.push({ id: "csss", section: "autres", label: "Cotisation spéciale de sécurité sociale", amount: r2(csss), status: "saisi", treatment: "Retenue sur salaire ; régularisation finale non estimée", source: "Profil fiscal", rule: "Montant retenu (projeté si partiel). Le barème définitif sur le revenu du ménage n'est pas paramétré.", inputs: [], params: [] }); }
  const regMissing = app.regulatedInterestMissing ?? null;
  const movable = (app.dividends ? app.dividends.withheld - (app.dividends.recoverable ?? 0) : 0) + sum(app.regulatedInterest.map((x) => x.withheld)) + (regMissing?.withheld ?? 0) + (app.otherInterest?.withheld ?? 0);
  if (app.dividends) lines.push({ id: "divwht", section: "placements", label: "Précompte mobilier sur dividendes", amount: r2(app.dividends.withheld), status: "repris", treatment: "Impôt libératoire retenu à la source", source: "Repris de Placements (dividendes)", rule: "Somme des précomptes saisis (belges et étrangers convertis)", inputs: [{ label: "Dividendes bruts", value: r2(app.dividends.gross), source: "Placements" }], params: [] });
  app.regulatedInterest.forEach((h, k) => lines.push({ id: `regint${k}`, section: "placements", label: `Épargne réglementée — ${h.holder}`, amount: r2(h.withheld), status: "repris", treatment: `Exonéré jusqu'à ${r2(h.exempt)} € ; précompte au-delà`, source: "Repris de Fiscalité (intérêts)", rule: "Exonération par personne", inputs: [{ label: "Intérêts bruts", value: r2(h.gross), source: "Saisie intérêts" }], params: ps(P.get("savings.regulated_exemption"), P.get("savings.regulated_wht_rate")) }));
  if (regMissing) lines.push({ id: "regint_missing", section: "placements", label: "Épargne réglementée", amount: null, status: "manquant", treatment: "Exonération par personne non calculée : paramètre de l'année absent", source: "Repris de Fiscalité (intérêts)", rule: "Précompte retenu repris ; exonération et précompte attendu non estimés.", inputs: [{ label: "Intérêts bruts", value: r2(regMissing.gross), source: "Saisie intérêts" }, { label: "Précompte retenu", value: r2(regMissing.withheld), source: "Saisie intérêts" }], params: ps(P.get("savings.regulated_exemption"), P.get("savings.regulated_wht_rate")), note: regMissing.reason });
  if (app.otherInterest) lines.push({ id: "othint", section: "placements", label: "Autres intérêts (précompte)", amount: r2(app.otherInterest.withheld), status: "repris", treatment: "Précompte libératoire", source: "Repris de Fiscalité (intérêts)", rule: "Montant retenu", inputs: [{ label: "Bruts", value: r2(app.otherInterest.gross), source: "Saisie intérêts" }], params: [] });
  addB("movable", "Précompte mobilier", movable, "repris");
  // Précompte immobilier
  let ovTotal = 0; let ovEstimated = false;
  const ovRate = P.get("ov.base_rate", "VL"), modestMax = P.get("ov.modest_home.ki_max", "VL"), modestPct = P.get("ov.modest_home.pct", "VL");
  profile.properties.forEach((prop, k) => {
    const share = (prop.sharePct ?? 100) / 100;
    if (prop.propertyTaxReal != null) { ovTotal += prop.propertyTaxReal; lines.push({ id: `ov${k}`, section: "autres", label: `Précompte immobilier — ${prop.label || "bien"}`, amount: r2(prop.propertyTaxReal), status: "saisi", treatment: "Taxe régionale annuelle", source: "Profil fiscal (avertissement-extrait de rôle)", rule: "Montant réel saisi", inputs: [], params: [] }); return; }
    const reg = prop.region ?? profile.region;
    if (reg === "VL" && prop.cadastralIncome != null && idx.v != null && ovRate.v != null && prop.provincialOpc != null && prop.municipalOpc != null) {
      let v = prop.cadastralIncome * idx.v * ovRate.v / 100 * (1 + prop.provincialOpc / 100 + prop.municipalOpc / 100) * share;
      const modest = prop.use === "own_home" && modestMax.v != null && modestPct.v != null && prop.cadastralIncome <= modestMax.v;
      if (modest) v *= 1 - modestPct.v! / 100;
      ovTotal += v; ovEstimated = true;
      lines.push({ id: `ov${k}`, section: "autres", label: `Précompte immobilier — ${prop.label || "bien"}`, amount: r2(v), status: statusOf(ps(idx, ovRate, modestMax, modestPct), "estime"), treatment: "Taxe régionale annuelle (Flandre)", source: "Calcul", rule: "RC × indexation × taux flamand × (1 + additionnels provinciaux/100 + communaux/100) × quote-part" + (modest ? " − réduction habitation modeste" : "") + ". Réductions pour enfants et handicap non estimées.", inputs: [{ label: "Revenu cadastral", value: prop.cadastralIncome, source: "Profil fiscal" }, { label: "Additionnels prov. / comm.", value: `${prop.provincialOpc} / ${prop.municipalOpc}`, source: "Profil fiscal" }], params: ps(idx, ovRate, modestMax, modestPct) });
    } else {
      lines.push({ id: `ov${k}`, section: "autres", label: `Précompte immobilier — ${prop.label || "bien"}`, amount: null, status: "manquant", treatment: "Taxe régionale annuelle", source: "—", rule: reg !== "VL" ? "Calcul automatique disponible pour la Flandre uniquement : saisissez le montant de l'avertissement-extrait de rôle." : "Saisissez le montant réel ou le revenu cadastral et les additionnels.", inputs: [], params: [] });
      warnings.push({ text: `Précompte immobilier « ${prop.label || "bien"} » non renseigné.`, step: "immobilier" });
    }
  });
  addB("ov", "Précompte immobilier", ovTotal, ovEstimated ? "estime" : "saisi");
  // Véhicules
  const veh = sum(profile.vehicles.map((v) => sum([v.annualTax, v.registrationTax])));
  profile.vehicles.forEach((v, k) => lines.push({ id: `veh${k}`, section: "autres", label: `Taxes de circulation — ${v.label || "véhicule"}`, amount: v.annualTax == null && v.registrationTax == null ? null : r2(sum([v.annualTax, v.registrationTax])), status: v.annualTax == null && v.registrationTax == null ? "manquant" : "saisi", treatment: "Taxe régionale", source: "Profil fiscal", rule: "Montant de l'avis de paiement (calcul automatique non fiable : dépend de la norme Euro, du CO2 et de la puissance).", inputs: [{ label: "Taxe annuelle", value: v.annualTax, source: "Profil fiscal" }, { label: "Taxe de mise en circulation", value: v.registrationTax, source: "Profil fiscal" }], params: [] }));
  addB("vehicle", "Taxes de circulation", veh, "saisi");
  // Placements
  if (app.tob) lines.push({ id: "tob", section: "placements", label: "Taxe sur les opérations de bourse", amount: r2(app.tob.paid), status: "repris", treatment: "Prélevée par le courtier à chaque opération", source: "Repris de Placements (transactions)", rule: "Somme des TOB saisies sur les transactions de l'année", inputs: [], params: [] });
  addB("tob", "Taxe sur les opérations de bourse", app.tob?.paid, "repris");
  if (app.reynders) { lines.push({ id: "reynders", section: "placements", label: "Taxe Reynders (fonds obligataires)", amount: r2(app.reynders), status: "repris", treatment: "Précompte à la vente", source: "Repris de Placements", rule: "Somme des montants saisis", inputs: [], params: [] }); addB("reynders", "Taxe Reynders", app.reynders, "repris"); }
  if (app.cgt) {
    lines.push({ id: "cgt", section: "placements", label: "Taxe sur les plus-values", amount: app.cgt.estimatedTax == null ? null : r2(app.cgt.estimatedTax), status: app.cgt.estimatedTax == null ? "manquant" : app.cgt.incomplete?.length ? "a_verifier" : "estime", treatment: "Imposition distincte des plus-values réalisées", source: "Repris de Placements (calcul par lot)", rule: "(plus-values nettes − exonération) × taux", inputs: [{ label: "Plus-values nettes réalisées", value: r2(app.cgt.net), source: "Placements" }, { label: "Exonération", value: app.cgt.exemption, source: "Paramètre" }], params: ps(P.get("cgt.rate"), P.get("cgt.exemption")), note: [app.cgt.reason, ...(app.cgt.incomplete ?? [])].filter(Boolean).join(" ") || undefined });
    addB("cgt", "Taxe sur les plus-values", app.cgt.estimatedTax, "estime");
  }
  // Taxe sur comptes-titres
  const tr = P.get("tct.rate"), tt = P.get("tct.threshold"), tc = P.get("tct.cap_pct");
  if (app.securitiesAccountValue != null && tt.v != null && app.securitiesAccountValue >= tt.v && tr.v != null && tc.v != null) {
    const v = Math.min(app.securitiesAccountValue * tr.v / 100, (app.securitiesAccountValue - tt.v) * tc.v / 100);
    lines.push({ id: "tct", section: "placements", label: "Taxe annuelle sur les comptes-titres", amount: r2(v), status: "estime", treatment: "Valeur moyenne au-delà du seuil", source: "Calcul (valeur actuelle comme approximation de la moyenne)", rule: "min(valeur × taux, 10 % de l'excédent sur le seuil)", inputs: [{ label: "Valeur du portefeuille", value: r2(app.securitiesAccountValue), source: "Placements" }], params: ps(tr, tt, tc) });
    addB("tct", "Taxe sur les comptes-titres", v, "estime");
  } else if (app.securitiesAccountValue != null && tt.v != null) {
    lines.push({ id: "tct", section: "placements", label: "Taxe annuelle sur les comptes-titres", amount: 0, status: "calcule", treatment: "Non due sous le seuil", source: "Calcul", rule: `Valeur du portefeuille sous le seuil de ${tt.v} € (appréciation par compte, approximation)`, inputs: [], params: ps(tt) });
  }
  // Autres taxes saisies
  profile.otherLevies.forEach((o, k) => lines.push({ id: `lev${k}`, section: "autres", label: o.label || "Taxe", amount: o.amount, status: o.amount == null ? "manquant" : "saisi", treatment: "Taxe locale ou régionale", source: "Profil fiscal", rule: "Montant saisi", inputs: [], params: [] }));
  addB("other", "Autres taxes saisies", sum(profile.otherLevies.map((o) => o.amount)), "saisi");
  // Taxes indirectes (optionnel)
  if (profile.indirect.enabled) {
    const vat = P.get("vat.standard");
    const spend = sum(profile.indirect.categories.map((c) => app.expensesByCategory[c]));
    const v = vat.v != null ? spend * vat.v / (100 + vat.v) : null;
    lines.push({ id: "vat", section: "autres", label: "Taxes indirectes (estimation indicative)", amount: v == null ? null : r2(v), status: "estime", treatment: "TVA comprise dans vos dépenses (taux normal appliqué à toutes les catégories choisies)", source: "Repris de Budget", rule: "Dépenses × TVA / (100 + TVA). Les taux réduits et accises ne sont pas distingués.", inputs: [{ label: "Dépenses retenues", value: r2(spend), source: "Budget" }], params: ps(vat) });
    addB("indirect", "Taxes indirectes (indicatif)", v, "estime");
  }
  burden.sort((a, b) => b.amount - a.amount);

  const totalBurden = sum(burden.map((b) => b.amount));
  const grossIncome = sum(pr.map((p) => p.gross)) + sum(profile.persons.map((p) => p.selfEmployed?.netProfit)) + sum(pr.map((p) => p.replacement + p.other)) + realEstateTotal
    + (app.dividends?.gross ?? 0) + sum(app.regulatedInterest.map((x) => x.gross)) + (regMissing?.gross ?? 0) + (app.otherInterest?.gross ?? 0) + sum(profile.persons.map((p) => sum([p.employee?.arrears, p.employee?.severance])));
  const indirect = burden.find((b) => b.key === "indirect")?.amount ?? 0;

  // Déjà payé : montants réellement retenus (non projetés)
  const alreadyPaid = sum(profile.persons.map((p) => sum([p.employee?.withholding, p.employee?.socialContrib, p.employee?.csssWithheld, p.replacement?.withholding, p.selfEmployed?.prepayments, p.selfEmployed?.socialContrib])))
    + (profile.prepayments ?? 0) + (app.dividends?.withheld ?? 0) + sum(app.regulatedInterest.map((x) => x.withheld)) + (regMissing?.withheld ?? 0) + (app.otherInterest?.withheld ?? 0) + (app.tob?.paid ?? 0) + (app.reynders ?? 0) + (app.cgt?.withheld ?? 0)
    + sum(profile.properties.map((p) => p.propertyTaxReal)) + veh + sum(profile.otherLevies.map((o) => o.amount));
  const stillDue = Math.max(totalBurden - indirect - alreadyPaid, 0);

  // Cash-flow mensuel (retenues salariales réparties sur les mois couverts, TOB au mois de l'opération)
  const monthly = Array.from({ length: 12 }, (_, m) => ({ month: m + 1, paid: 0, projected: 0 }));
  profile.persons.forEach((p, i) => {
    const e = p.employee; if (!e) return;
    const months = e.monthsCovered ?? 12; const perM = sum([e.withholding, e.socialContrib, e.csssWithheld]) / months;
    for (let m = 0; m < 12; m++) { if (m < months) monthly[m].paid += perM; else if (profile.annualize) monthly[m].projected += perM; }
  });
  app.tobByMonth.forEach((v, m) => { monthly[m].paid += v; });

  // Cascade (ménage)
  const G = sum(pr.map((p) => p.gross)) + sum(profile.persons.map((p) => p.selfEmployed?.netProfit)) + sum(pr.map((p) => p.replacement + p.other)) + realEstateTotal;
  const S = sum(pr.map((p) => p.ssc)) + sum(lines.filter((l) => l.id.startsWith("sscse")).map((l) => l.amount));
  const C = sum(pr.map((p) => p.profCosts)) + sum(profile.persons.map((p) => p.selfEmployed?.vapz)) + sum(maintDeduct);
  const waterfall: TaxResult["waterfall"] = [
    { label: "Revenus bruts", value: r2(G), kind: "start" },
    { label: "Cotisations sociales", value: r2(-S), kind: "minus" },
    { label: "Frais et déductions", value: r2(-C), kind: "minus" },
    { label: "Revenu imposable", value: r2(sum(pr.map((p) => p.taxable))), kind: "subtotal" },
    { label: "Impôt selon le barème", value: r2(sum(pr.map((p) => p.scaleTax))), kind: "start" },
    { label: "Quotité exemptée", value: r2(-sum(pr.map((p) => p.tfsReduction))), kind: "minus" },
    { label: "Réductions d'impôt", value: r2(-sum(pr.map((p) => p.reductions + p.workBonus))), kind: "minus" },
    { label: "Revenus distincts", value: r2(sum(pr.map((p) => p.separate))), kind: "plus" },
    { label: "Additionnels communaux", value: r2(sum(pr.map((p) => p.municipal))), kind: "plus" },
    { label: "Précomptes et versements", value: r2(-credits), kind: "minus" },
    { label: result >= 0 ? "Supplément" : "Remboursement", value: r2(result), kind: "end" },
  ];

  // Taux marginal : impact de +100 € de rémunération brute sur l'impôt et les cotisations
  let marginalRate: number | null = null;
  if (!opts.skipMarginal) {
    const i0 = profile.persons.findIndex((p) => p.employee?.grossTaxable != null);
    if (i0 >= 0) {
      const clone: TaxProfile = JSON.parse(JSON.stringify(profile));
      const e = clone.persons[i0].employee!; const f = pr[i0].factor;
      e.grossTaxable = e.grossTaxable! + 100 / f;
      if (e.socialContrib != null) { const rate = P.get("ssc.employee.rate").v; if (rate != null) e.socialContrib += (100 / f) * rate / 100; }
      const alt = computeTax(clone, params, incomeYear, app, { skipMarginal: true });
      const before = ippTotal + sscTot, after = alt.ipp.total + (alt.burden.find((b) => b.key === "ssc")?.amount ?? 0);
      marginalRate = (after - before) / 100 * 100;
    }
  }

  const used = Array.from(P.used.values());
  // incomplet : un revenu ou un calcul manquant, une réduction ou une ligne de placements non estimée
  // faute de paramètre, ou des ventes laissées hors du calcul des plus-values
  const complete = scaleOk && base.v != null && muni != null
    && !lines.some((l) => l.amount == null && (l.section === "revenus" || l.section === "calcul" || ((l.section === "deductions" || l.section === "placements") && l.status === "manquant")))
    && !(app.cgt?.incomplete?.length);
  const dl = P.get("ipp.assessment_deadline_mmdd");
  const assessmentBy = dl.v != null ? `${String(Math.round(dl.v) % 100).padStart(2, "0")}/${String(Math.floor(dl.v / 100)).padStart(2, "0")}/${incomeYear + 2}` : null;

  return {
    incomeYear, assessmentYear: incomeYear + 1, joint, complete, provisional: P.provisional,
    persons: pr, lines, ipp: { total: r2(ippTotal + (increase ?? 0)), credits: r2(credits), result: r2(result), municipalMissing: muni == null },
    burden, totalBurden: r2(totalBurden), grossIncome: r2(grossIncome), averageRate: grossIncome > 0 ? (totalBurden - indirect) / grossIncome * 100 : null,
    marginalRate, netDisposable: r2(grossIncome - (totalBurden - indirect)), alreadyPaid: r2(alreadyPaid), stillDue: r2(stillDue),
    waterfall, monthly: monthly.map((m) => ({ ...m, paid: r2(m.paid), projected: r2(m.projected) })), warnings,
    params: used, toCheck: used.filter((u) => u.status !== "checked").length, missingParams: Array.from(P.missing), assessmentBy,
  };
}

/** Éléments exonérés : vérifie les plafonds paramétrés (ils ne sont jamais imposés ici). */
function checkExempt(e: NonNullable<Person["employee"]>, P: Params, lines: Line[], i: number, who: string, f: number) {
  const items: { id: string; label: string; amount: number | null; key: string; limit: (v: number) => number | null; rule: string }[] = [
    { id: "meal", label: "Chèques-repas (part patronale)", amount: e.mealVoucherCount != null && e.mealVoucherEmployerPart != null ? e.mealVoucherCount * e.mealVoucherEmployerPart : null, key: "exempt.meal_voucher_employer", limit: (v) => e.mealVoucherEmployerPart != null && e.mealVoucherEmployerPart > v ? 1 : 0, rule: "Exonérés si l'intervention patronale par chèque ne dépasse pas le maximum." },
    { id: "telework", label: "Indemnité de bureau (télétravail)", amount: e.teleworkMonthly != null ? e.teleworkMonthly * 12 : null, key: "exempt.telework_month", limit: (v) => e.teleworkMonthly != null && e.teleworkMonthly > v ? 1 : 0, rule: "Exonérée jusqu'au maximum mensuel." },
    { id: "bike", label: "Indemnité vélo", amount: e.bikeAllowance, key: "exempt.bike_max", limit: (v) => e.bikeAllowance != null && e.bikeAllowance > v ? 1 : 0, rule: "Exonérée jusqu'au maximum annuel." },
    { id: "commute", label: "Intervention déplacements domicile-travail", amount: e.commuteAllowance, key: "exempt.commute_other", limit: (v) => e.commuteAllowance != null && e.commuteAllowance > v ? 1 : 0, rule: "Transports en commun : exonération totale ; autre moyen : jusqu'au maximum annuel." },
    { id: "cao90", label: "Bonus salarial (CCT 90)", amount: e.cao90Bonus, key: "exempt.cao90", limit: (v) => e.cao90Bonus != null && e.cao90Bonus > v ? 1 : 0, rule: "Exonéré d'impôt jusqu'au maximum ; cotisation de solidarité retenue." },
  ];
  for (const it of items) {
    if (it.amount == null || it.amount <= 0) continue;
    const p = P.get(it.key);
    const over = p.v != null ? it.limit(p.v) : null;
    lines.push({ id: `${it.id}${i}`, section: "revenus", label: `${it.label}${who}`, amount: Math.round(it.amount * 100) / 100, status: p.v == null ? "manquant" : over ? "a_verifier" : "saisi",
      treatment: over ? "Au-delà du plafond exonéré : la partie excédentaire est en principe imposable (vérifiez votre fiche)" : "Exonéré d'impôt", source: "Profil fiscal", rule: it.rule, inputs: [], params: p.p ? [p.p] : [], person: i });
  }
  void f;
}

/** Différences entre deux calculs, ligne par ligne (journal « ce qui a changé »). */
export function diffResults(prev: { lines: { id: string; label: string; amount: number | null }[]; result: number; totalBurden: number } | null, cur: TaxResult) {
  if (!prev) return [];
  const out: { label: string; before: number | null; after: number | null; delta: number }[] = [];
  const pm = new Map(prev.lines.map((l) => [l.id, l]));
  for (const l of cur.lines) {
    const p = pm.get(l.id); const before = p?.amount ?? null, after = l.amount;
    const d = (after ?? 0) - (before ?? 0);
    if (Math.abs(d) >= 1 || (before == null) !== (after == null)) out.push({ label: l.label, before, after, delta: Math.round(d) });
    pm.delete(l.id);
  }
  for (const p of Array.from(pm.values())) if (p.amount != null && Math.abs(p.amount) >= 1) out.push({ label: p.label, before: p.amount, after: null, delta: -Math.round(p.amount) });
  return out.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 12);
}

/** Résumé persistant d'un calcul (pour l'historique, chiffré côté serveur). */
export const summarize = (r: TaxResult) => ({ lines: r.lines.map((l) => ({ id: l.id, label: l.label, amount: l.amount })), result: r.ipp.result, totalBurden: r.totalBurden });

/** Empreinte des entrées (détection d'un changement) — FNV-1a, sans dépendance. */
export function hashInputs(x: unknown): string {
  const s = JSON.stringify(x); let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
