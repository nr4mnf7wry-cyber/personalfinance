import { buildLots, lotParts, lotMethods, type LotTx } from "@/lib/finance/lots";
import { xirr, twr, annualize, cumulativeFromAnnual, Flow, TwrPoint } from "@/lib/finance/performance";
import { portfolioAt, InstrumentLike, PricePoint, dayKey } from "@/lib/finance/valuation";
import { formatDate } from "@/lib/format";
// Performance d'un portefeuille sur une période — assemble valorisation, flux et méthodes.
// Hypothèse documentée : les montants en devise sont convertis au taux de change actuel
// (l'historique des taux n'est pas conservé).
import { rateOf, Rates } from "@/lib/fx/rates";

export type PerfTx = LotTx;
export type PerfDividend = { date: string; instrumentId: string; gross: number; withholdingTax: number; net: number; currency: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n));
const utc = (d: Date) => new Date(Date.parse(dayKey(d) + "T00:00:00Z"));

/**
 * Résultat réalisé de chaque vente, lot par lot (FIFO par défaut, LIFO si l'instrument l'exige) :
 * produit net (après frais et taxes de vente) − valeur d'acquisition des lots vendus
 * (prix payé + frais d'achat, + apport employeur pour les actions reçues). null si une valeur manque.
 */
export function realizedResults(transactions: PerfTx[], rates: Rates, methods?: Record<string, string | undefined>) {
  const { sales } = buildLots(transactions, { methods });
  return sales.map((x) => {
    const r = rateOf(rates, x.currency);
    return { date: x.date, key: x.key, result: x.result == null ? null : x.result * r, costs: x.costs * r, lots: x.consumed };
  });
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
  // Flux :
  //  • investisseur (XIRR, rendement du capital propre) : seulement l'argent réellement payé ou reçu ;
  //    les actions de l'employeur n'y entrent pas — elles apparaissent comme un gain.
  //  • portefeuille (TWR, rendement des placements) : la valeur à l'acquisition entre comme apport,
  //    pour ne mesurer que l'évolution du cours après réception. Dividendes réinvestis : rendement.
  let costs = 0, contributions = 0, withdrawals = 0, employerContributions = 0;
  let employerValueMissing = false;
  for (const t of transactions) {
    if (!inPeriod(t.date) || t.lotStatus === "forfeited") continue;
    const r = rateOf(rates, t.currency);
    const c = ((t.fees ?? 0) + (t.tob ?? 0) + (t.otherTaxes ?? 0)) * r;
    costs += c;
    if (t.type === "vente") { const net = t.amount * r - c; add(t.date, net, -net); withdrawals += net; continue; }
    const parts = lotParts(t);
    const own = parts.own * r;
    if (parts.employer == null) employerValueMissing = true;
    const employer = (parts.employer ?? 0) * r;
    add(t.date, -own, own + employer);
    contributions += own; employerContributions += employer;
  }
  let dividendsNet = 0, dividendsGross = 0, withholding = 0;
  for (const d of dividends) {
    if (!inPeriod(d.date)) continue;
    const r = rateOf(rates, d.currency);
    dividendsNet += d.net * r; dividendsGross += d.gross * r; withholding += d.withholdingTax * r;
    add(d.date, d.net * r, -d.net * r); // distribué hors du portefeuille
  }

  const realizedList = realizedResults(transactions, rates, lotMethods(instruments)).filter((x) => inPeriod(x.date));
  const realizedUnknown = realizedList.some((x) => x.result == null);
  const realized = realizedList.reduce((s, x) => s + (x.result ?? 0), 0);
  const costOfHeld = endVal.items.reduce((s, i) => s + (i.valueEur != null ? i.costEur ?? 0 : 0), 0);
  const unrealized = endVal.complete ? endVal.marketValue - costOfHeld : null;
  const periodDays = Math.max(Math.round((endDay.getTime() - startDay.getTime()) / 86_400_000), 1);

  // Disponibilité : il faut une valorisation complète au début et à la fin
  const reasons: string[] = [];
  if (!endVal.complete) reasons.push("Valeur actuelle incomplète (prix ou taux manquants).");
  if (startVal && !startVal.complete) reasons.push("Valeur de début de période indisponible : historique de prix insuffisant.");
  if (employerValueMissing) reasons.push("Valeur à l'acquisition manquante pour un lot reçu de l'employeur : rendement des placements (TWR) non calculable.");

  let xirrAnnual: number | null = null, twrCum: number | null = null;
  const valuationOk = endVal.complete && (!startVal || startVal.complete);
  if (valuationOk) {
    const flows: Flow[] = [];
    if (startValue > 0) flows.push({ date: iso(startDay), amount: -startValue });
    days.forEach((f, d) => flows.push({ date: d, amount: f.investor }));
    flows.push({ date: iso(endDay), amount: endVal.marketValue });
    xirrAnnual = xirr(flows);

    // TWR : valeur juste avant chaque jour de flux (clôture de la veille)
    const pts: TwrPoint[] = [{ date: iso(startDay), valueBefore: startValue, inflow: 0 }];
    let twrOk = !employerValueMissing;
    for (const d of Array.from(days.keys()).sort()) {
      const before = portfolioAt(transactions, instruments, histories, rates, addDays(new Date(d + "T00:00:00Z"), -1));
      if (!before.complete) { twrOk = false; reasons.push(`TWR : prix manquant la veille du ${formatDate(d)}.`); break; }
      pts.push({ date: d, valueBefore: before.marketValue, inflow: days.get(d)!.portfolio });
    }
    pts.push({ date: iso(endDay), valueBefore: endVal.marketValue, inflow: 0 });
    twrCum = twrOk ? twr(pts) : null;
  }

  return {
    startValue: startVal ? startValue : 0, endValue: endVal.marketValue, endComplete: endVal.complete,
    contributions, employerContributions, withdrawals, costs, dividendsNet, dividendsGross, withholding,
    realized: realizedUnknown ? null : realized, unrealized, periodDays,
    // résultat de la période (sur votre capital) = variation de valeur − apports propres + retraits + revenus distribués.
    // Il inclut donc les actions reçues de l'employeur (employerContributions), qui sont un gain pour vous.
    periodResult: endVal.complete && (!startVal || startVal.complete) ? endVal.marketValue - startValue - contributions + withdrawals + dividendsNet : null,
    xirrAnnual, xirrCumulative: xirrAnnual != null ? cumulativeFromAnnual(xirrAnnual, periodDays) : null,
    twrCumulative: twrCum, twrAnnual: twrCum != null ? annualize(twrCum, periodDays) : null,
    reasons,
  };
}
