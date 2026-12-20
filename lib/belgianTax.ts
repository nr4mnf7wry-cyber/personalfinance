// Fiscalité belge des placements — estimations traçables (paramètre, année, source).
// Aide à la lecture de la déclaration, PAS un calcul d'impôt ni un conseil fiscal.
import { getParam, TaxParam, ParamResult } from "./tax";
import { rateOf, Rates } from "./rates";
import { priceAt, PricePoint } from "./valuation";

export type TobClass = "low" | "mid" | "high" | "none";
export const TOB_CLASS_LABEL: Record<TobClass, string> = {
  low: "0,12 % — ETF/sicav distribuants, capitalisants enregistrés EEE hors Belgique, obligations, SIR",
  mid: "0,35 % — actions, fonds non enregistrés EEE",
  high: "1,32 % — sicav capitalisantes enregistrées en Belgique (FSMA)",
  none: "Exonéré (souscription primaire, OLO…)",
};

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

export type CgtTx = { date: string; instrumentId?: string | null; ticker: string; type: string; quantity: number; amount: number; currency?: string | null; fees?: number; tob?: number; otherTaxes?: number; cgtWithheld?: number };

/**
 * Plus-values sur actifs financiers (depuis 2026) — ESTIMATION.
 * • Valeur de référence : cours au 31/12/2025 pour les titres détenus à cette date, sinon prix d'acquisition.
 * • Identification des parts vendues : prix moyen pondéré (HYPOTHÈSE : la méthode légale n'a pas été vérifiée).
 * • Pertes : déduites des gains de la même année uniquement.
 * • Produits d'épargne-pension exclus (traitement non vérifié).
 */
export function capitalGains(params: TaxParam[], year: number, transactions: CgtTx[], instruments: { id: string; isPensionSavings?: boolean; name?: string }[], histories: Record<string, PricePoint[]>, rates: Rates, carriedForward = 0) {
  const rate = getParam(params, "cgt.rate", year);
  const ex = getParam(params, "cgt.exemption", year);
  const cap = getParam(params, "cgt.exemption_max", year);
  const excluded = new Set<string>();
  const unknownRef = new Set<string>();
  const sales: { date: string; key: string; gain: number }[] = [];
  const pools = new Map<string, { qty: number; basis: number; refApplied: boolean; unknown: boolean }>();
  const ordered = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
  const instOf = (k: string) => instruments.find((i) => i.id === k);
  for (const t of ordered) {
    const key = t.instrumentId ?? t.ticker;
    if (instOf(key)?.isPensionSavings) { excluded.add(key); continue; }
    const r = rateOf(rates, t.currency);
    const p = pools.get(key) ?? { qty: 0, basis: 0, refApplied: false, unknown: false };
    // franchissement du 31/12/2025 : la base des titres détenus devient leur valeur à cette date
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
      const proceeds = (t.amount - (t.fees ?? 0) - (t.tob ?? 0) - (t.otherTaxes ?? 0)) * r;
      if (new Date(t.date).getFullYear() === year) {
        if (p.unknown) unknownRef.add(key); else sales.push({ date: t.date, key, gain: proceeds - avg * q });
      }
      p.basis -= avg * q; p.qty -= q;
    } else {
      p.qty += t.quantity; p.basis += (t.amount + (t.fees ?? 0) + (t.tob ?? 0) + (t.otherTaxes ?? 0)) * r;
    }
    pools.set(key, p);
  }
  const gains = sales.filter((s) => s.gain > 0).reduce((a, s) => a + s.gain, 0);
  const losses = sales.filter((s) => s.gain < 0).reduce((a, s) => a - s.gain, 0);
  const net = gains - losses;
  const withheld = ordered.filter((t) => new Date(t.date).getFullYear() === year).reduce((a, t) => a + (t.cgtWithheld ?? 0) * rateOf(rates, t.currency), 0);
  const base = { sales, gains, losses, net, withheld, excluded: Array.from(excluded), unknownReference: Array.from(unknownRef) };
  if (year < 2026) return { ...base, ok: false as const, reason: "Pas de taxe sur les plus-values avant 2026." };
  if (!rate.ok) return { ...base, ...fail(rate) };
  if (!ex.ok) return { ...base, ...fail(ex) };
  const exemption = Math.min(ex.value + carriedForward, cap.ok ? cap.value : ex.value + carriedForward);
  const taxable = Math.max(net - exemption, 0);
  return { ...base, ok: true as const, exemption, taxable, estimatedTax: taxable * rate.value / 100, ratePct: rate.value,
    unusedExemption: Math.max(exemption - Math.max(net, 0), 0), verified: rate.verified && ex.verified };
}
