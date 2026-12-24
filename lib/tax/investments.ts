// Fiscalité belge des placements — estimations traçables (paramètre, année, source).
// Aide à la lecture de la déclaration, PAS un calcul d'impôt ni un conseil fiscal.
import { dayKey, localToday } from "@/lib/dates";
import { asAcq, buildLots, EMPLOYER_ACQ } from "@/lib/finance/lots";
import { priceAt, PricePoint } from "@/lib/finance/valuation";
import { formatPctSmart } from "@/lib/format";
import { eurAmountOf } from "@/lib/fx/historical";
import { rateOf, Rates } from "@/lib/fx/rates";
import { sum } from "@/lib/num";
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

export type CgtTx = { id?: string; date: string; instrumentId?: string | null; ticker: string; type: string; quantity: number; amount: number; currency?: string | null; fees?: number; tob?: number; otherTaxes?: number; cgtWithheld?: number;
  acquisitionType?: string | null; fmvAtAcquisition?: number | null; lotStatus?: string | null; fxRateToEur?: number | null };

/** Paramètre date (AAAAMMJJ) → « AAAA-MM-JJ ». */
const ymdOf = (v: number) => { const n = Math.round(v); return `${Math.floor(n / 10000)}-${String(Math.floor(n / 100) % 100).padStart(2, "0")}-${String(n % 100).padStart(2, "0")}`; };
const frDay = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/**
 * Plus-values sur actifs financiers — ESTIMATION. Loi du 6 avril 2026 (MB 21/04/2026), texte adopté
 * DOC 56 1244/008 = 1244/010 ; dates lues dans les paramètres « cgt.start_date » et « cgt.reference_date ».
 * • Identification des parts vendues : FIFO (art. 102, § 1er, al. 4 CIR 92), lots de lib/finance/lots.ts
 *   (même découpage que la page Investissements, mais toujours FIFO, quelle que soit la méthode de l'instrument).
 *   Options du contribuable non calculées : valeur d'acquisition démontrée et valeur moyenne pour les actifs
 *   acquis avant la date de début (art. 102, § 4, al. 4, cessions jusqu'au 31/12/2030).
 * • Conversion en euro au cours du jour de l'achat et de la vente (art. 102, § 1er, al. 5) : taux BCE figé
 *   sur l'opération (fxRateToEur) ; taux absent → taux du jour, ligne signalée « à vérifier ».
 * • Actifs acquis avant la date de début : valeur au dernier cours de clôture à la date de référence
 *   (art. 102, § 4). Cours de référence d'une date antérieure (même mois, tolérance de données) : signalé.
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
  const startP = getParam(params, "cgt.start_date", year);
  const refP = getParam(params, "cgt.reference_date", year);
  const empBasis = getParam(params, "employer.cgt_basis_benefit_value", year);
  const excluded = new Set<string>();
  const unknownRef = new Set<string>();
  const employerBasisUnknown = new Set<string>();
  const toVerify = new Set<string>();
  const sales: { date: string; key: string; gain: number }[] = [];
  const instOf = (k: string) => instruments.find((i) => i.id === k);
  const nameOf = (k: string) => instOf(k)?.name ?? k;
  const kept = transactions.filter((t) => {
    const key = t.instrumentId ?? t.ticker;
    if (instOf(key)?.isPensionSavings) { excluded.add(key); return false; }
    return true;
  });
  const withheld = transactions.filter((t) => new Date(t.date).getFullYear() === year).reduce((a, t) => a + (t.cgtWithheld ?? 0) * rateOf(rates, t.currency), 0);
  const result = (referenceDate: string | null) => {
    const gains = sales.filter((s) => s.gain > 0).reduce((a, s) => a + s.gain, 0);
    const losses = sales.filter((s) => s.gain < 0).reduce((a, s) => a - s.gain, 0);
    return { sales, gains, losses, net: gains - losses, withheld, excluded: Array.from(excluded), unknownReference: Array.from(unknownRef),
      employerBasisUnknown: Array.from(employerBasisUnknown), employerBasisReason: empBasis.ok ? null : empBasis.reason,
      toVerify: Array.from(toVerify), method: "fifo" as const, referenceDate, referenceLabel: referenceDate ? frDay(referenceDate) : null };
  };
  if (!startP.ok || !refP.ok) {
    // année antérieure à la date de début connue : pas de taxe (aucun chiffre repris d'une autre année)
    const known = params.filter((p) => p.key === "cgt.start_date" && p.value != null).map((p) => ymdOf(p.value as number)).sort()[0];
    if (known && year < Number(known.slice(0, 4))) return { ...result(null), ok: false as const, reason: `Pas de taxe sur les plus-values avant le ${frDay(known)}.` };
    return { ...result(null), ...fail(!startP.ok ? startP : refP) };
  }
  const start = ymdOf(startP.value);
  const refDay = ymdOf(refP.value);
  if (start > `${year}-12-31`) return { ...result(refDay), ok: false as const, reason: `Pas de taxe sur les plus-values avant le ${frDay(start)}.` };

  // montant en EUR au cours du jour de l'opération ; taux du jour signalé, jamais silencieux
  const eurOf = (amount: number, t: CgtTx, key: string): number | null => {
    const v = eurAmountOf({ amount, currency: t.currency, fxRateToEur: t.fxRateToEur }, rates);
    if (v.source === "today") toVerify.add(`${nameOf(key)} : taux de change du ${frDay(dayKey(t.date))} non enregistré, estimation au taux du jour.`);
    if (v.source === "missing") toVerify.add(`${nameOf(key)} : aucun taux de change pour ${t.currency} — vente non estimée.`);
    return v.value;
  };
  // valeur unitaire de référence (EUR) des actifs acquis avant la date de début ; null = cours manquant
  const refCache = new Map<string, number | null>();
  const refUnit = (key: string): number | null => {
    if (refCache.has(key)) return refCache.get(key) as number | null;
    const pt = priceAt(histories[key] ?? [], refDay);
    let v: number | null = null;
    // tolérance de données (pas une règle légale) : un cours du même mois que la date de référence
    if (pt && pt.date.slice(0, 7) === refDay.slice(0, 7)) {
      if (pt.date.slice(0, 10) !== refDay) toVerify.add(`${nameOf(key)} : cours du ${frDay(pt.date)} utilisé comme dernier cours de clôture au ${frDay(refDay)}.`);
      const cur = (pt.currency ?? "EUR").toUpperCase();
      // taux BCE de la date de référence non enregistré : taux du jour
      if (cur !== "EUR") toVerify.add(`${nameOf(key)} : cours de référence en ${cur} converti au taux du jour (taux du ${frDay(refDay)} non enregistré).`);
      v = pt.price * rateOf(rates, cur);
    }
    refCache.set(key, v);
    return v;
  };

  const withIds = kept.map((t, i) => ({ ...t, id: t.id ?? `cgt${i}` }));
  const byId = new Map(withIds.map((t) => [t.id, t]));
  // FIFO imposé par la loi : aucune méthode par instrument n'est transmise
  for (const s of buildLots(withIds).sales) {
    if (new Date(s.date).getFullYear() !== year || dayKey(s.date) < start) continue;
    const saleTx = byId.get(s.saleId as string) as CgtTx;
    let cost = 0;
    let blocked: "ref" | "emp" | "fx" | null = null;
    for (const c of s.consumed) {
      const lotTx = byId.get(c.lotId) as CgtTx;
      if (dayKey(lotTx.date) < start) {
        const u = refUnit(s.key);
        if (u == null) { blocked = "ref"; break; }
        cost += u * c.quantity; continue;
      }
      let amt: number | null = c.acquisition;
      if (EMPLOYER_ACQ.has(c.acquisitionType)) {
        if (!empBasis.ok || lotTx.fmvAtAcquisition == null) { blocked = "emp"; break; }
        amt = empBasis.value === 1 ? c.acquisition : c.own;
      }
      const v = amt == null ? null : eurOf(amt, lotTx, s.key);
      if (v == null) { blocked = amt == null ? "emp" : "fx"; break; }
      cost += v;
    }
    const proceeds = blocked ? null : eurOf(s.netProceeds, saleTx, s.key);
    if (blocked === "ref") unknownRef.add(s.key);
    else if (blocked === "emp") employerBasisUnknown.add(s.key);
    else if (proceeds != null) sales.push({ date: s.date, key: s.key, gain: proceeds - cost });
  }
  const base = result(refDay);
  if (!rate.ok) return { ...base, ...fail(rate) };
  if (!ex.ok) return { ...base, ...fail(ex) };
  const exemption = Math.min(ex.value + carriedForward, cap.ok ? cap.value : ex.value + carriedForward);
  const taxable = Math.max(base.net - exemption, 0);
  return { ...base, ok: true as const, exemption, taxable, estimatedTax: taxable * rate.value / 100, ratePct: rate.value,
    unusedExemption: Math.max(exemption - Math.max(base.net, 0), 0), verified: rate.verified && ex.verified };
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
