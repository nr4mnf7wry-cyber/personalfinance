// Fiscalité belge des placements — estimations traçables (paramètre, année, source).
// Aide à la lecture de la déclaration, PAS un calcul d'impôt ni un conseil fiscal.
import { dayKey, localToday } from "@/lib/dates";
import { asAcq, EMPLOYER_ACQ } from "@/lib/finance/lots";
import { priceAt, PricePoint } from "@/lib/finance/valuation";
import { formatPctSmart } from "@/lib/format";
import { rateOf, Rates } from "@/lib/fx/rates";
import { getParam, TaxParam, ParamResult } from "@/lib/tax/params";

export type TobClass = "low" | "mid" | "high" | "none";
/** Description des catégories TOB, sans taux : le taux vient toujours des paramètres (tob.<classe>.rate). */
export const TOB_CLASS_LABEL: Record<TobClass, string> = {
  low: "ETF/sicav distribuants, capitalisants enregistrés EEE hors Belgique, obligations, SIR",
  mid: "Actions, fonds non enregistrés EEE",
  high: "Sicav capitalisantes enregistrées en Belgique (FSMA)",
  none: "Exonéré (souscription primaire, OLO…)",
};

/** Libellé d'une catégorie TOB avec le taux paramétré de l'année (« 0,35 % — … ») ; sans paramètre : description seule. */
export function tobClassLabel(cls: TobClass, params?: TaxParam[], year?: number): string {
  if (cls === "none" || !params || year == null) return TOB_CLASS_LABEL[cls];
  const rate = getParam(params, `tob.${cls}.rate`, year);
  return rate.ok ? `${formatPctSmart(rate.value, 2)} — ${TOB_CLASS_LABEL[cls]}` : TOB_CLASS_LABEL[cls];
}

type Fail = { ok: false; reason: string };
const fail = (r: ParamResult): Fail => ({ ok: false, reason: (r as any).reason });

/** TOB attendue pour une opération (montant en EUR) : min(montant × taux, plafond). */
export function tobExpected(params: TaxParam[], year: number, amountEur: number, cls: TobClass) {
  if (cls === "none") return { ok: true as const, value: 0, ratePct: 0, cap: 0 };
  const rate = getParam(params, `tob.${cls}.rate`, year);
  const cap = getParam(params, `tob.${cls}.cap`, year);
  if (!rate.ok) return fail(rate);
  if (!cap.ok) return fail(cap);
  return { ok: true as const, value: Math.min(amountEur * rate.value / 100, cap.value), ratePct: rate.value, cap: cap.value, verified: rate.verified && cap.verified };
}

export type InterestLine = { incomeYear: number; holder: string; isRegulated: boolean; grossInterest: number; withholdingTax: number; institution: string };

/** Épargne réglementée : exonération PAR PERSONNE, précompte sur l'excédent. */
export function regulatedSavings(params: TaxParam[], year: number, lines: InterestLine[]) {
  const ex = getParam(params, "savings.regulated_exemption", year);
  const rate = getParam(params, "savings.regulated_wht_rate", year);
  if (!ex.ok) return fail(ex);
  if (!rate.ok) return fail(rate);
  const holders = new Map<string, { gross: number; withheld: number }>();
  for (const l of lines.filter((x) => x.incomeYear === year && x.isRegulated)) {
    const h = holders.get(l.holder) ?? { gross: 0, withheld: 0 };
    h.gross += l.grossInterest; h.withheld += l.withholdingTax; holders.set(l.holder, h);
  }
  const perHolder = Array.from(holders.entries()).map(([holder, h]) => {
    const exempt = Math.min(h.gross, ex.value);
    const taxable = Math.max(h.gross - ex.value, 0);
    return { holder, gross: h.gross, exempt, taxable, expectedTax: taxable * rate.value / 100, withheld: h.withheld };
  });
  return { ok: true as const, exemption: ex.value, ratePct: rate.value, perHolder, verified: ex.verified && rate.verified };
}

export type DividendLine = { date: string; gross: number; withholdingTax: number; currency: string; instrumentType: string };

/** Exonération des dividendes d'actions via la déclaration (fonds et sicav exclus). */
export function dividendExemption(params: TaxParam[], year: number, dividends: DividendLine[], rates: Rates) {
  const ex = getParam(params, "dividend.exemption", year);
  const rate = getParam(params, "dividend.wht_rate", year);
  const inYear = dividends.filter((d) => new Date(d.date).getFullYear() === year);
  const eligible = inYear.filter((d) => d.instrumentType === "share");
  const eligibleGross = eligible.reduce((s, d) => s + d.gross * rateOf(rates, d.currency), 0);
  const eligibleWithheld = eligible.reduce((s, d) => s + d.withholdingTax * rateOf(rates, d.currency), 0);
  const totals = {
    gross: inYear.reduce((s, d) => s + d.gross * rateOf(rates, d.currency), 0),
    withheld: inYear.reduce((s, d) => s + d.withholdingTax * rateOf(rates, d.currency), 0),
    eligibleGross, excludedCount: inYear.length - eligible.length,
  };
  if (!ex.ok) return { ...fail(ex), totals };
  if (!rate.ok) return { ...fail(rate), totals };
  // estimation : précompte sur la tranche exonérée, plafonné au précompte réellement retenu sur ces dividendes
  const recoverable = Math.min(Math.min(eligibleGross, ex.value) * rate.value / 100, eligibleWithheld);
  return { ok: true as const, exemption: ex.value, ratePct: rate.value, recoverable, totals, verified: ex.verified && rate.verified };
}

export type CgtTx = { date: string; instrumentId?: string | null; ticker: string; type: string; quantity: number; amount: number; currency?: string | null; fees?: number; tob?: number; otherTaxes?: number; cgtWithheld?: number;
  acquisitionType?: string | null; fmvAtAcquisition?: number | null; lotStatus?: string | null };

/**
 * Plus-values sur actifs financiers (depuis 2026) — ESTIMATION.
 * • Valeur de référence : cours au 31/12/2025 pour les titres détenus à cette date, sinon prix d'acquisition.
 * • Identification des parts vendues : prix moyen pondéré (HYPOTHÈSE : la méthode légale n'a pas été vérifiée).
 * • Pertes : déduites des gains de la même année uniquement.
 * • Produits d'épargne-pension exclus (traitement non vérifié).
 * • Actions reçues de l'employeur : valeur d'acquisition selon le paramètre
 *   « employer.cgt_basis_benefit_value » (1 = valeur imposée comme avantage, 0 = prix payé).
 *   Paramètre absent : les ventes concernées sont signalées, sans estimation.
 */
export function capitalGains(params: TaxParam[], year: number, transactions: CgtTx[], instruments: { id: string; isPensionSavings?: boolean; name?: string }[], histories: Record<string, PricePoint[]>, rates: Rates, carriedForward = 0) {
  const rate = getParam(params, "cgt.rate", year);
  const ex = getParam(params, "cgt.exemption", year);
  const cap = getParam(params, "cgt.exemption_max", year);
  const excluded = new Set<string>();
  const unknownRef = new Set<string>();
  const employerBasisUnknown = new Set<string>();
  const empBasis = getParam(params, "employer.cgt_basis_benefit_value", year);
  const sales: { date: string; key: string; gain: number }[] = [];
  const pools = new Map<string, { qty: number; basis: number; refApplied: boolean; unknown: boolean; empUnknown: boolean }>();
  const ordered = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
  const instOf = (k: string) => instruments.find((i) => i.id === k);
  for (const t of ordered) {
    const key = t.instrumentId ?? t.ticker;
    if (instOf(key)?.isPensionSavings) { excluded.add(key); continue; }
    if (t.lotStatus === "forfeited" || dayKey(t.date) > localToday()) continue; // lot perdu ou pas encore acquis (par jour)
    const r = rateOf(rates, t.currency);
    const p = pools.get(key) ?? { qty: 0, basis: 0, refApplied: false, unknown: false, empUnknown: false };
    // franchissement du 31/12/2025 : la base des titres détenus devient leur valeur à cette date
    // TODO paramètre : source officielle à trouver (date de référence 31/12/2025 et tolérance « ≥ 01/12 » du cours)
    if (!p.refApplied && t.date.slice(0, 10) > "2025-12-31") {
      if (p.qty > 1e-9) {
        const ref = priceAt(histories[key] ?? [], "2025-12-31");
        if (ref && ref.date >= "2025-12-01") p.basis = p.qty * ref.price * rateOf(rates, ref.currency);
        else p.unknown = true;
      }
      p.refApplied = true;
    }
    if (t.type === "vente") {
      const q = Math.min(t.quantity, p.qty);
      const avg = p.qty > 0 ? p.basis / p.qty : 0;
      // vente supérieure à la quantité détenue : seul le produit des parts détenues est retenu
      const share = t.quantity > 0 ? q / t.quantity : 0;
      const proceeds = (t.amount - (t.fees ?? 0) - (t.tob ?? 0) - (t.otherTaxes ?? 0)) * r * share;
      if (new Date(t.date).getFullYear() === year) {
        if (p.unknown) unknownRef.add(key);
        else if (p.empUnknown) employerBasisUnknown.add(key);
        else sales.push({ date: t.date, key, gain: proceeds - avg * q });
      }
      p.basis -= avg * q; p.qty -= q;
    } else {
      const costs = (t.fees ?? 0) + (t.tob ?? 0) + (t.otherTaxes ?? 0);
      let acquisition = t.amount;
      if (EMPLOYER_ACQ.has(asAcq(t.acquisitionType))) {
        if (!empBasis.ok || t.fmvAtAcquisition == null) p.empUnknown = true;
        else if (empBasis.value === 1) acquisition = Math.max(t.fmvAtAcquisition * t.quantity, t.amount);
      }
      p.qty += t.quantity; p.basis += (acquisition + costs) * r;
    }
    pools.set(key, p);
  }
  const gains = sales.filter((s) => s.gain > 0).reduce((a, s) => a + s.gain, 0);
  const losses = sales.filter((s) => s.gain < 0).reduce((a, s) => a - s.gain, 0);
  const net = gains - losses;
  const withheld = ordered.filter((t) => new Date(t.date).getFullYear() === year).reduce((a, t) => a + (t.cgtWithheld ?? 0) * rateOf(rates, t.currency), 0);
  const base = { sales, gains, losses, net, withheld, excluded: Array.from(excluded), unknownReference: Array.from(unknownRef),
    employerBasisUnknown: Array.from(employerBasisUnknown), employerBasisReason: empBasis.ok ? null : empBasis.reason };
  // TODO paramètre : source officielle à trouver (première année de la taxe sur les plus-values)
  if (year < 2026) return { ...base, ok: false as const, reason: "Pas de taxe sur les plus-values avant 2026." };
  if (!rate.ok) return { ...base, ...fail(rate) };
  if (!ex.ok) return { ...base, ...fail(ex) };
  const exemption = Math.min(ex.value + carriedForward, cap.ok ? cap.value : ex.value + carriedForward);
  const taxable = Math.max(net - exemption, 0);
  return { ...base, ok: true as const, exemption, taxable, estimatedTax: taxable * rate.value / 100, ratePct: rate.value,
    unusedExemption: Math.max(exemption - Math.max(net, 0), 0), verified: rate.verified && ex.verified };
}

export type EmpTaxTx = CgtTx & { id?: string; taxableBenefit?: number | null; benefitTaxYear?: number | null; payrollTaxWithheld?: number | null; lockUntil?: string | null; planName?: string | null; reyndersTax?: number };

/**
 * Actions de l'employeur — section de l'année de revenus.
 * • Avantage imposable : montant reconnu (fiche de paie, en EUR) = chiffre RÉEL ; à défaut, ESTIMATION
 *   = valeur à l'acquisition − prix payé, réduite de la décote d'indisponibilité si les paramètres
 *   de l'année existent et que la période de blocage atteint la durée minimale.
 * • Un avantage déjà imposé via la paie est affiché à titre d'information : aucun impôt supplémentaire n'est calculé.
 */
export function employerEquityTax(params: TaxParam[], year: number, transactions: EmpTaxTx[], dividends: { date: string; instrumentId: string; gross: number; withholdingTax: number; currency: string }[], employerIds: Set<string>, rates: Rates) {
  const disc = getParam(params, "employer.lockup_discount_pct", year);
  const minY = getParam(params, "employer.lockup_min_years", year);
  const lots = transactions.filter((t) => t.type !== "vente" && t.lotStatus !== "forfeited" && EMPLOYER_ACQ.has(asAcq(t.acquisitionType))
    && dayKey(t.date) <= localToday() && (t.benefitTaxYear ?? new Date(t.date).getFullYear()) === year).map((t) => {
    const r = rateOf(rates, t.currency);
    const gross = t.fmvAtAcquisition != null ? Math.max(t.fmvAtAcquisition * t.quantity - t.amount, 0) * r : null;
    const lockYears = t.lockUntil ? (Date.parse(t.lockUntil) - Date.parse(t.date)) / (365.25 * 86_400_000) : 0;
    let estimate: number | null = null, estimateReason: string | null = null, discountApplied = false;
    if (t.taxableBenefit == null) {
      if (gross == null) estimateReason = "Valeur à l'acquisition manquante.";
      else if (lockYears > 0 && (!disc.ok || !minY.ok)) estimateReason = (!disc.ok ? disc.reason : (minY as any).reason) as string;
      else if (lockYears > 0 && disc.ok && minY.ok && lockYears >= minY.value) { estimate = gross * (1 - disc.value / 100); discountApplied = true; }
      else estimate = gross;
    }
    return {
      id: t.id, date: t.date, instrumentId: t.instrumentId, acquisitionType: asAcq(t.acquisitionType), planName: t.planName ?? null, quantity: t.quantity,
      // montants repris de la fiche de paie / fiche 281.10 : déjà en EUR, jamais convertis
      recognized: t.taxableBenefit != null ? t.taxableBenefit : null,
      payrollWithheld: t.payrollTaxWithheld != null ? t.payrollTaxWithheld : null,
      grossBenefit: gross, estimate, estimateReason, discountApplied,
    };
  });
  const divs = dividends.filter((d) => employerIds.has(d.instrumentId) && new Date(d.date).getFullYear() === year);
  const sales = transactions.filter((t) => t.type === "vente" && t.instrumentId && employerIds.has(t.instrumentId) && new Date(t.date).getFullYear() === year);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  return {
    lots,
    recognizedTotal: sum(lots.map((l) => l.recognized ?? 0)),
    payrollWithheldTotal: sum(lots.map((l) => l.payrollWithheld ?? 0)),
    estimatedTotal: sum(lots.filter((l) => l.recognized == null).map((l) => l.estimate ?? 0)),
    estimateMissing: lots.filter((l) => l.recognized == null && l.estimate == null).length,
    dividends: { gross: sum(divs.map((d) => d.gross * rateOf(rates, d.currency))), withheld: sum(divs.map((d) => d.withholdingTax * rateOf(rates, d.currency))), count: divs.length },
    sales: sales.map((t) => ({ date: t.date, quantity: t.quantity, proceeds: t.amount * rateOf(rates, t.currency), cgtWithheld: (t.cgtWithheld ?? 0) * rateOf(rates, t.currency), reynders: (t.reyndersTax ?? 0) * rateOf(rates, t.currency) })),
    params: [disc, minY],
  };
}
