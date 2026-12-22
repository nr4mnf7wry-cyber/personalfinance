// Épargne automatique — DÉFINITIONS UNIQUES (docs/epargne.md), à partir de ce qui est réellement détenu.
//  Épargne totale (stock) = liquidités (soldes de fin de mois) + investissements (valeur de marché)
//                           + épargne-pension (valeur) [+ actions employeur acquises, bloquées incluses ou non].
//  Épargne du mois (flux) = Δ liquidités + argent propre net investi (achats − ventes) — voir aggregate.computeMonthTotals.
//  Effet marché           = variation de valeur due aux cours (calcul indépendant, position par position).
//  Actions reçues         = valeur à la réception des actions de l'employeur (ligne à part, jamais de l'épargne).
//  Contrôle               : Δ stock = épargne du mois + effet marché + actions reçues ; un écart > 1 € est signalé.
//  Taux d'épargne         = épargne du mois ÷ revenus nets du mois.
//  Mois sans soldes       : ancienne méthode (catégories « Épargne » saisies), marquée « Historique (méthode ancienne) ».
import type { MonthTotals } from "@/lib/finance/aggregate";
import { asAcq, EMPLOYER_ACQ, lotParts, lotMethods } from "@/lib/finance/lots";
import { holdings } from "@/lib/finance/metrics";
import { priceAt, type InstrumentLike, type PricePoint } from "@/lib/finance/valuation";
import { rateOf, type Rates } from "@/lib/fx/rates";

type Tx = { id?: string; date: string; ticker: string; type: string; quantity: number; amount: number; currency?: string | null; instrumentId?: string | null;
  fees?: number | null; tob?: number | null; otherTaxes?: number | null; acquisitionType?: string | null; fmvAtAcquisition?: number | null; lotStatus?: string | null; lockUntil?: string | null };
type Inst = InstrumentLike & { isPensionSavings?: boolean; isEmployer?: boolean };

const r2 = (x: number) => Math.round(x * 100) / 100;
const endOfMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0, 23, 59, 59));
const iso = (d: Date) => d.toISOString().slice(0, 10);

export type HoldingsValue = { investments: number | null; pension: number | null; lockedEmployer: number; missing: string[] };

/** Valeur des titres détenus à une date (cours à cette date, quelle que soit son ancienneté ; prix manquant → null). */
export function valueAt(tx: Tx[], instruments: Inst[], histories: Record<string, PricePoint[]>, rates: Rates, at: Date): HoldingsValue {
  const pos = holdings(tx as any, new Date(at.getTime() + 1), lotMethods(instruments));
  const byId = new Map(instruments.map((i) => [i.id, i]));
  let inv = 0, pen = 0; const missing: string[] = [];
  for (const p of pos) {
    const pt = priceAt(histories[p.key] ?? [], iso(at));
    if (!pt) { missing.push(byId.get(p.key)?.name ?? p.key); continue; }
    const v = p.quantity * pt.price * rateOf(rates, pt.currency);
    if (byId.get(p.key)?.isPensionSavings) pen += v; else inv += v;
  }
  // part bloquée des actions de l'employeur (pour l'option « hors avoirs bloqués »)
  const locked = tx.filter((t) => t.type !== "vente" && t.lockUntil && Date.parse(t.lockUntil) > at.getTime() && Date.parse(t.date) <= at.getTime() && t.lotStatus !== "forfeited");
  const lockedEmployer = locked.reduce((s, t) => { const pt = priceAt(histories[t.instrumentId ?? t.ticker] ?? [], iso(at)); return s + (pt ? t.quantity * pt.price * rateOf(rates, pt.currency) : 0); }, 0);
  return { investments: missing.length ? null : r2(inv), pension: missing.length ? null : r2(pen), lockedEmployer: r2(lockedEmployer), missing };
}

/** Effet marché du mois, calculé position par position à partir des cours (indépendant des valorisations de stock). */
export function marketEffect(tx: Tx[], instruments: Inst[], histories: Record<string, PricePoint[]>, rates: Rates, year: number, month: number) {
  const start = endOfMonth(year, month - 1), end = endOfMonth(year, month);
  const qStart = new Map(holdings(tx as any, new Date(start.getTime() + 1), lotMethods(instruments)).map((p) => [p.key, p.quantity]));
  const inMonth = tx.filter((t) => { const d = Date.parse(t.date); return d > start.getTime() && d <= end.getTime() && t.lotStatus !== "forfeited"; });
  const keys = new Set([...Array.from(qStart.keys()), ...inMonth.map((t) => t.instrumentId ?? t.ticker)]);
  let total = 0; const missing: string[] = [];
  for (const k of Array.from(keys)) {
    const pe = priceAt(histories[k] ?? [], iso(end)); const ps = priceAt(histories[k] ?? [], iso(start));
    const q0 = qStart.get(k) ?? 0;
    if (!pe || (q0 > 0 && !ps)) { missing.push(instruments.find((i) => i.id === k)?.name ?? k); continue; }
    const P = (pt: PricePoint) => pt.price * rateOf(rates, pt.currency);
    let m = q0 > 0 ? q0 * (P(pe) - P(ps!)) : 0;
    for (const t of inMonth.filter((x) => (x.instrumentId ?? x.ticker) === k)) {
      const r = rateOf(rates, t.currency ?? "EUR");
      if (t.type === "vente") { m += t.amount * r - t.quantity * P(pe); continue; }
      const acq = asAcq(t.acquisitionType);
      const employer = EMPLOYER_ACQ.has(acq) ? lotParts({ ...t, ticker: t.ticker } as any).employer : 0;
      if (employer == null) { missing.push(`${k} (valeur à la réception)`); continue; }
      // valeur en fin de mois − argent propre (hors frais : ils sont déjà sortis des liquidités) − valeur reçue
      const own = acq === "dividend_reinvest" ? 0 : t.amount * r;
      m += t.quantity * P(pe) - own - employer * r;
    }
    total += m;
  }
  return { value: missing.length ? null : r2(total), missing };
}

export type MonthSavings = {
  year: number; month: number;
  method: "soldes" | "historique" | null;
  savings: number | null; rate: number | null;            // épargne du mois, taux (0–1)
  market: number | null; employerReceived: number;          // effet marché, actions reçues
  stockStart: number | null; stockEnd: number | null;       // épargne totale (stock)
  gap: number | null; reasons: string[];                    // contrôle de cohérence
};

export function monthSavings(t: MonthTotals | undefined, legacy: number | null, cashStart: number | null, cashEnd: number | null,
  data: { tx: Tx[]; instruments: Inst[]; histories: Record<string, PricePoint[]>; rates: Rates }, year: number, month: number, opts: { excludeLocked?: boolean } = {}): MonthSavings {
  const reasons: string[] = [];
  const vS = valueAt(data.tx, data.instruments, data.histories, data.rates, endOfMonth(year, month - 1));
  const vE = valueAt(data.tx, data.instruments, data.histories, data.rates, endOfMonth(year, month));
  const inv = (v: HoldingsValue) => (v.investments == null || v.pension == null ? null : v.investments + v.pension - (opts.excludeLocked ? v.lockedEmployer : 0));
  const stockStart = cashStart != null && inv(vS) != null ? r2(cashStart + inv(vS)!) : null;
  const stockEnd = cashEnd != null && inv(vE) != null ? r2(cashEnd + inv(vE)!) : null;
  if (cashEnd == null) reasons.push("Solde de fin de mois non confirmé");
  if (vE.missing.length || vS.missing.length) reasons.push(`Cours manquant : ${Array.from(new Set([...vS.missing, ...vE.missing])).join(", ")}`);
  const mk = marketEffect(data.tx, data.instruments, data.histories, data.rates, year, month);
  if (mk.missing.length) reasons.push(`Effet marché incomplet : ${mk.missing.join(", ")}`);
  const employerReceived = r2(t?.employerEquity ?? 0);
  let savings: number | null = null; let method: MonthSavings["method"] = null;
  if (t?.epargne != null) { savings = r2(t.epargne); method = "soldes"; }
  else if (legacy != null) { savings = r2(legacy); method = "historique"; }
  const rate = savings != null && t && t.revenus > 0 ? savings / t.revenus : null;
  // Contrôle : uniquement avec la méthode « soldes » (l'ancienne méthode n'est pas réconciliable)
  let gap: number | null = null;
  if (method === "soldes" && stockStart != null && stockEnd != null && mk.value != null && !opts.excludeLocked) {
    gap = r2(stockEnd - stockStart - savings! - mk.value - employerReceived);
    if (Math.abs(gap) > 1) reasons.push(`Écart de rapprochement : ${gap.toLocaleString("fr-BE")} €`);
  }
  return { year, month, method, savings, rate, market: mk.value, employerReceived, stockStart, stockEnd, gap, reasons };
}

/** Ancienne méthode : total des catégories « Épargne » saisies (mois sans soldes uniquement). */
export function legacySavings(entries: { year: number; month: number; group: string; amount: number }[], year: number, month: number) {
  const xs = entries.filter((e) => e.year === year && e.month === month && e.group === "epargne");
  return xs.length ? r2(xs.reduce((a, e) => a + e.amount, 0)) : null;
}

/** Solde de fin de mois attendu = solde précédent + revenus − dépenses saisis − argent investi net (achats − ventes). */
export function expectedEndBalance(prevEnd: number | null, t: MonthTotals | undefined) {
  if (prevEnd == null || !t) return null;
  return r2(prevEnd + t.revenus - t.fixes - t.variables - t.netInvested);
}
