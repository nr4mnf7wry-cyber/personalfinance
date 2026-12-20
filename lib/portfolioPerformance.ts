// Performance d'un portefeuille sur une période — assemble valorisation, flux et méthodes.
// Hypothèse documentée : les montants en devise sont convertis au taux de change actuel
// (l'historique des taux n'est pas conservé).
import { rateOf, Rates } from "./rates";
import { portfolioAt, InstrumentLike, PricePoint, dayKey } from "./valuation";
import { xirr, twr, annualize, cumulativeFromAnnual, Flow, TwrPoint } from "./performance";

export type PerfTx = { id?: string; date: string; ticker: string; type: string; quantity: number; amount: number; currency?: string | null; instrumentId?: string | null; fees?: number; tob?: number; otherTaxes?: number };
export type PerfDividend = { date: string; instrumentId: string; gross: number; withholdingTax: number; net: number; currency: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n));
const utc = (d: Date) => new Date(Date.parse(dayKey(d) + "T00:00:00Z"));

/** Résultat réalisé de chaque vente (méthode du prix moyen pondéré, coûts déduits). */
export function realizedResults(transactions: PerfTx[], rates: Rates) {
  const state = new Map<string, { qty: number; cost: number }>();
  const out: { date: string; key: string; result: number; costs: number }[] = [];
  for (const t of [...transactions].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = t.instrumentId ?? t.ticker;
    const s = state.get(key) ?? { qty: 0, cost: 0 };
    const r = rateOf(rates, t.currency);
    const costs = (t.fees ?? 0) + (t.tob ?? 0) + (t.otherTaxes ?? 0);
    if (t.type === "vente") {
      const avg = s.qty > 0 ? s.cost / s.qty : 0;
      const q = Math.min(t.quantity, s.qty);
      out.push({ date: t.date, key, result: (t.amount - avg * q - costs) * r, costs: costs * r });
      s.cost -= avg * q; s.qty -= q;
    } else { s.qty += t.quantity; s.cost += t.amount; }
    state.set(key, s);
  }
  return out;
}

export function computePerformance(input: {
  transactions: PerfTx[]; dividends: PerfDividend[]; instruments: InstrumentLike[];
  histories: Record<string, PricePoint[]>; rates: Rates; start: Date | null; end: Date;
}) {
  const { transactions, dividends, instruments, histories, rates, end } = input;
  const endDay = utc(end);
  const firstTx = transactions.length ? new Date([...transactions].sort((a, b) => a.date.localeCompare(b.date))[0].date) : null;
  const startDay = input.start ? utc(input.start) : firstTx ? utc(firstTx) : endDay;
  const startsBeforeHistory = !firstTx || startDay <= utc(firstTx);

  const endVal = portfolioAt(transactions, instruments, histories, rates, endDay);
  const startVal = startsBeforeHistory ? null : portfolioAt(transactions, instruments, histories, rates, addDays(startDay, -1));
  const startValue = startVal ? startVal.marketValue : 0;

  // Flux de la période
  const inPeriod = (d: string) => d.slice(0, 10) >= iso(startDay) && d.slice(0, 10) <= iso(endDay);
  type DayFlow = { investor: number; portfolio: number };
  const days = new Map<string, DayFlow>();
  const add = (d: string, inv: number, port: number) => {
    const k = d.slice(0, 10); const f = days.get(k) ?? { investor: 0, portfolio: 0 };
    f.investor += inv; f.portfolio += port; days.set(k, f);
  };
  let costs = 0, contributions = 0, withdrawals = 0;
  for (const t of transactions) {
    if (!inPeriod(t.date)) continue;
    const r = rateOf(rates, t.currency);
    const c = ((t.fees ?? 0) + (t.tob ?? 0) + (t.otherTaxes ?? 0)) * r;
    costs += c;
    if (t.type === "vente") { const net = t.amount * r - c; add(t.date, net, -net); withdrawals += net; }
    else { const paid = t.amount * r + c; add(t.date, -paid, paid); contributions += paid; }
  }
  let dividendsNet = 0, dividendsGross = 0, withholding = 0;
  for (const d of dividends) {
    if (!inPeriod(d.date)) continue;
    const r = rateOf(rates, d.currency);
    dividendsNet += d.net * r; dividendsGross += d.gross * r; withholding += d.withholdingTax * r;
    add(d.date, d.net * r, -d.net * r); // distribué hors du portefeuille
  }

  const realized = realizedResults(transactions, rates).filter((x) => inPeriod(x.date)).reduce((s, x) => s + x.result, 0);
  const costOfHeld = endVal.items.reduce((s, i) => s + (i.valueEur != null ? i.costEur ?? 0 : 0), 0);
  const unrealized = endVal.complete ? endVal.marketValue - costOfHeld : null;
  const periodDays = Math.max(Math.round((endDay.getTime() - startDay.getTime()) / 86_400_000), 1);

  // Disponibilité : il faut une valorisation complète au début et à la fin
  const reasons: string[] = [];
  if (!endVal.complete) reasons.push("Valeur actuelle incomplète (prix ou taux manquants).");
  if (startVal && !startVal.complete) reasons.push("Valeur de début de période indisponible : historique de prix insuffisant.");

  let xirrAnnual: number | null = null, twrCum: number | null = null;
  if (reasons.length === 0) {
    const flows: Flow[] = [];
    if (startValue > 0) flows.push({ date: iso(startDay), amount: -startValue });
    days.forEach((f, d) => flows.push({ date: d, amount: f.investor }));
    flows.push({ date: iso(endDay), amount: endVal.marketValue });
    xirrAnnual = xirr(flows);

    // TWR : valeur juste avant chaque jour de flux (clôture de la veille)
    const pts: TwrPoint[] = [{ date: iso(startDay), valueBefore: startValue, inflow: 0 }];
    let twrOk = true;
    for (const d of Array.from(days.keys()).sort()) {
      const before = portfolioAt(transactions, instruments, histories, rates, addDays(new Date(d + "T00:00:00Z"), -1));
      if (!before.complete) { twrOk = false; reasons.push(`TWR : prix manquant la veille du ${new Date(d).toLocaleDateString("fr-FR")}.`); break; }
      pts.push({ date: d, valueBefore: before.marketValue, inflow: days.get(d)!.portfolio });
    }
    pts.push({ date: iso(endDay), valueBefore: endVal.marketValue, inflow: 0 });
    twrCum = twrOk ? twr(pts) : null;
  }

  return {
    startValue: startVal ? startValue : 0, endValue: endVal.marketValue, endComplete: endVal.complete,
    contributions, withdrawals, costs, dividendsNet, dividendsGross, withholding,
    realized, unrealized, periodDays,
    // résultat de la période = variation de valeur − apports nets + revenus distribués
    periodResult: endVal.complete && (!startVal || startVal.complete) ? endVal.marketValue - startValue - contributions + withdrawals + dividendsNet : null,
    xirrAnnual, xirrCumulative: xirrAnnual != null ? cumulativeFromAnnual(xirrAnnual, periodDays) : null,
    twrCumulative: twrCum, twrAnnual: twrCum != null ? annualize(twrCum, periodDays) : null,
    reasons,
  };
}
