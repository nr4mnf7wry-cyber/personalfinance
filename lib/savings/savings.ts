// Épargne automatique — DÉFINITIONS UNIQUES (ce commentaire fait foi ; résumé dans docs/simplification.md), à partir de ce qui est réellement détenu.
//  Épargne totale (stock) = liquidités (soldes de fin de mois) + investissements (valeur de marché)
//                           + épargne-pension (valeur) [+ actions employeur acquises, bloquées incluses ou non].
//  Épargne du mois (flux) = Δ liquidités + argent propre net investi (achats − ventes) — voir aggregate.computeMonthTotals.
//  Effet marché           = variation de valeur due aux cours (calcul indépendant, position par position).
//  Actions reçues         = valeur à la réception des actions de l'employeur (ligne à part, jamais de l'épargne).
//  Contrôle               : Δ stock = épargne du mois + effet marché + actions reçues ; un écart > 1 € est signalé.
//  Taux d'épargne         = épargne du mois ÷ revenus nets du mois.
//  Mois sans soldes       : épargne INCONNUE (null). Les anciennes catégories « Épargne » saisies ne sont qu'une note
//                           (`legacy`, méthode « historique ») : jamais un chiffre d'épargne ni un taux.
//  Devise sans taux       : valeur manquante (null + `missing`), jamais 0.
import type { MonthTotals } from "@/lib/finance/aggregate";
import { employerInstrumentIds } from "@/lib/finance/employerEquity";
import { asAcq, buildLots, EMPLOYER_ACQ, lotParts, lotMethods } from "@/lib/finance/lots";
import { holdings } from "@/lib/finance/metrics";
import { priceAt, valueHolding, type InstrumentLike, type PricePoint } from "@/lib/finance/valuation";
import { rateOf, type Rates } from "@/lib/fx/rates";
import { r2 } from "@/lib/num";

type Tx = { id?: string; date: string; ticker: string; type: string; quantity: number; amount: number; currency?: string | null; instrumentId?: string | null;
  fees?: number | null; tob?: number | null; otherTaxes?: number | null; acquisitionType?: string | null; fmvAtAcquisition?: number | null; lotStatus?: string | null; lockUntil?: string | null };
type Inst = InstrumentLike & { isPensionSavings?: boolean; isEmployer?: boolean };

const endOfMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0, 23, 59, 59));
const iso = (d: Date) => d.toISOString().slice(0, 10);

export type HoldingsValue = { investments: number | null; pension: number | null; lockedEmployer: number; missing: string[] };

// Jour AAAA-MM-JJ de `at` à minuit UTC : valueHolding/priceAt le lisent comme un jour interne (pas de décalage de fuseau)
const dayOf = (at: Date) => new Date(iso(at) + "T00:00:00Z");

/** Valeur des titres détenus à une date (cours à cette date, quelle que soit son ancienneté ; prix ou taux manquant → null). */
export function valueAt(tx: Tx[], instruments: Inst[], histories: Record<string, PricePoint[]>, rates: Rates, at: Date): HoldingsValue {
  const methods = lotMethods(instruments);
  const pos = holdings(tx as any, new Date(at.getTime() + 1), methods);
  const byId = new Map(instruments.map((i) => [i.id, i]));
  let inv = 0, pen = 0; const missing: string[] = [];
  for (const p of pos) {
    // valorisation unique (lib/finance/valuation) : assurance épargne-pension = valeur du contrat, pas quantité × prix
    const h = valueHolding(p, byId.get(p.key), histories[p.key] ?? [], rates, dayOf(at));
    if (h.valueEur == null) { missing.push(byId.get(p.key)?.name ?? p.key); continue; }
    if (byId.get(p.key)?.isPensionSavings) pen += h.valueEur; else inv += h.valueEur;
  }
  // part bloquée des actions de l'employeur (option « hors avoirs bloqués ») : lots bloqués RESTANTS, comme
  // employerEquitySummary.lockedValue (ventes déduites, instruments employeur uniquement)
  const ids = employerInstrumentIds(tx as any, instruments);
  const { lots } = buildLots(tx as any, { before: new Date(at.getTime() + 1), methods });
  const lockedEmployer = lots.filter((l) => l.status === "locked" && ids.has(l.key)).reduce((s, l) => {
    const pt = priceAt(histories[l.key] ?? [], iso(at)); const r = pt ? rateOf(rates, pt.currency) : 0;
    return s + (pt && r ? l.remaining * pt.price * r : 0); // sans prix/taux : la position est déjà dans `missing`
  }, 0);
  return { investments: missing.length ? null : r2(inv), pension: missing.length ? null : r2(pen), lockedEmployer: r2(lockedEmployer), missing };
}

/** Effet marché du mois, calculé position par position à partir des cours (indépendant des valorisations de stock). */
export function marketEffect(tx: Tx[], instruments: Inst[], histories: Record<string, PricePoint[]>, rates: Rates, year: number, month: number) {
  const start = endOfMonth(year, month - 1), end = endOfMonth(year, month);
  const qStart = new Map(holdings(tx as any, new Date(start.getTime() + 1), lotMethods(instruments)).map((p) => [p.key, p.quantity]));
  const inMonth = tx.filter((t) => { const d = Date.parse(t.date); return d > start.getTime() && d <= end.getTime() && t.lotStatus !== "forfeited"; });
  const keys = new Set([...Array.from(qStart.keys()), ...inMonth.map((t) => t.instrumentId ?? t.ticker)]);
  let total = 0; const missing: string[] = [];
  const nameOf = (k: string) => instruments.find((i) => i.id === k)?.name ?? k;
  for (const k of Array.from(keys)) {
    const pe = priceAt(histories[k] ?? [], iso(end)); const ps = priceAt(histories[k] ?? [], iso(start));
    const q0 = qStart.get(k) ?? 0;
    const txs = inMonth.filter((x) => (x.instrumentId ?? x.ticker) === k);
    // taux manquant = valeur inconnue (jamais 0)
    const noRate = (pe && !rateOf(rates, pe.currency)) || (q0 > 0 && ps && !rateOf(rates, ps.currency)) || txs.some((t) => !rateOf(rates, t.currency ?? "EUR"));
    if (!pe || (q0 > 0 && !ps) || noRate) { missing.push(nameOf(k)); continue; }
    const P = (pt: PricePoint) => pt.price * rateOf(rates, pt.currency);
    if (instruments.find((i) => i.id === k)?.type === "pension_insurance") {
      // contrat : le « prix » est la valeur totale du relevé → effet marché = Δ relevé − versements + rachats
      const qEnd = q0 + txs.reduce((a, t) => a + (t.type === "vente" ? -t.quantity : t.quantity), 0);
      let m = (qEnd > 0 ? P(pe) : 0) - (q0 > 0 ? P(ps!) : 0);
      for (const t of txs) m += (t.type === "vente" ? 1 : -1) * t.amount * rateOf(rates, t.currency ?? "EUR");
      total += m; continue;
    }
    let m = q0 > 0 ? q0 * (P(pe) - P(ps!)) : 0;
    for (const t of txs) {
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
  savings: number | null; rate: number | null;            // épargne du mois, taux (0–1) — null sans soldes
  legacy: number | null;                                    // ancienne méthode (catégories « Épargne ») : note seulement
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
  // Définition unique (aggregate.computeMonthTotals) : sans soldes, l'épargne est inconnue. L'ancienne méthode
  // reste une note annotée (« Historique »), jamais un chiffre d'épargne ni un taux.
  if (t?.epargne != null) { savings = r2(t.epargne); method = "soldes"; }
  else if (legacy != null) method = "historique";
  const rate = savings != null && t && t.revenus > 0 ? savings / t.revenus : null;
  // Contrôle : uniquement avec la méthode « soldes » (l'ancienne méthode n'est pas réconciliable)
  let gap: number | null = null;
  if (method === "soldes" && stockStart != null && stockEnd != null && mk.value != null && !opts.excludeLocked) {
    gap = r2(stockEnd - stockStart - savings! - mk.value - employerReceived);
    if (Math.abs(gap) > 1) reasons.push(`Écart de rapprochement : ${gap.toLocaleString("fr-BE")} €`);
  }
  return { year, month, method, savings, rate, legacy: legacy == null ? null : r2(legacy), market: mk.value, employerReceived, stockStart, stockEnd, gap, reasons };
}

/** Ancienne méthode : total des catégories « Épargne » saisies — note « Historique » seulement (mois sans soldes). */
export function legacySavings(entries: { year: number; month: number; group: string; amount: number }[], year: number, month: number) {
  const xs = entries.filter((e) => e.year === year && e.month === month && e.group === "epargne");
  return xs.length ? r2(xs.reduce((a, e) => a + e.amount, 0)) : null;
}

/** Solde de fin de mois attendu = solde précédent + revenus − dépenses saisis − argent investi net (achats − ventes). */
export function expectedEndBalance(prevEnd: number | null, t: MonthTotals | undefined) {
  if (prevEnd == null || !t) return null;
  return r2(prevEnd + t.revenus - t.fixes - t.variables - t.netInvested);
}

/**
 * Épargne totale (stock) au dernier solde de fin de mois connu — MÊME définition que la Vue d'ensemble et
 * Patrimoine › Épargne totale : liquidités + investissements + épargne-pension à la fin de ce mois (sans non coté).
 */
export function latestSavingsStock(balances: { year: number; month: number; endBalance: number | null }[],
  data: { tx: Tx[]; instruments: Inst[]; histories: Record<string, PricePoint[]>; rates: Rates }, opts: { excludeLocked?: boolean } = {}) {
  const last = balances.filter((b) => b.endBalance != null).sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month)).slice(-1)[0];
  if (!last) return null;
  const v = valueAt(data.tx, data.instruments, data.histories, data.rates, endOfMonth(last.year, last.month));
  const cash = last.endBalance as number;
  const total = v.investments != null && v.pension != null ? r2(cash + v.investments + v.pension - (opts.excludeLocked ? v.lockedEmployer : 0)) : null;
  return { year: last.year, month: last.month, cash, ...v, total };
}
