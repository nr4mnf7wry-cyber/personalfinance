// Patrimoine ligne par ligne (pur, testé : tests/actifs.test.ts) : chaque euro une seule fois, à sa valeur actuelle.
//  Comptes · Placements (cotés, hors pension et employeur) · Épargne-pension · Actions de l'employeur · chaque actif saisi
//  à la main avec les prêts qui le financent · chaque prêt sans actif. Somme (valeur − dette) = patrimoine net en valeur
//  de marché de lib/finance/wealth (même date, mêmes règles : titre sans cours compté à son prix d'achat et signalé).
import { dayText } from "@/lib/couple/period";
import { asKind, assetValueAt, ownedAt, pctAt, type AssetKind } from "@/lib/finance/assets";
import { debtRemaining, liquidBalanceOfMonth, startedBy, type DebtLike, type PrivateInv } from "@/lib/finance/metrics";
import { monthEnd, valueDate, wealthAt, type WealthData } from "@/lib/finance/wealth";
import { rateOf } from "@/lib/fx/rates";
import { r2 } from "@/lib/num";
import { marketEffect } from "@/lib/savings/savings";

export type LineKind = "cash" | "listed" | "pension" | "employer" | AssetKind | "loan";
export type WealthLine = { key: string; kind: LineKind; label: string; value: number | null; debt: number; loanIds: string[]; href: string; incomplete: boolean };
type Asset = PrivateInv & { id: string }; type Loan = DebtLike & { id: string; name?: string; assetId?: string | null };

export const LINE_LABEL = { cash: "Comptes", listed: "Placements", pension: "Épargne-pension", employer: "Actions de l'employeur" } as const;

export function wealthLinesAt(d: WealthData, at: Date, liquid: number | null, employerIds: Set<string>): WealthLine[] {
  const w = wealthAt(d, at, liquid);
  const g = { listed: 0, pension: 0, employer: 0 }, held = { listed: 0, pension: 0, employer: 0 }, bad = { listed: false, pension: false, employer: false };
  for (const it of w.portfolio.items) {
    const inst = (d.instruments as { id: string; isPensionSavings?: boolean }[]).find((i) => i.id === it.key);
    const k = inst?.isPensionSavings ? "pension" : employerIds.has(it.key) ? "employer" : "listed";
    held[k]++; g[k] += it.valueEur ?? it.costEur ?? 0; if (it.valueEur == null) bad[k] = true;
  }
  const out: WealthLine[] = [{ key: "cash", kind: "cash", label: LINE_LABEL.cash, value: liquid, debt: 0, loanIds: [], href: "/patrimoine/comptes", incomplete: liquid == null }];
  const HREF = { listed: "/patrimoine/investissements", pension: "/patrimoine/epargne-pension", employer: "/patrimoine/actions-employeur" };
  for (const k of ["listed", "pension", "employer"] as const) if (held[k]) out.push({ key: k, kind: k, label: LINE_LABEL[k], value: r2(g[k]), debt: 0, loanIds: [], href: HREF[k], incomplete: bad[k] });
  const loans = d.debts as Loan[]; const linked = new Set<string>();
  for (const a of d.privateInvestments as Asset[]) {
    if (!ownedAt(a, at)) continue;
    const rate = rateOf(d.rates, a.currency); const mine = loans.filter((l) => l.assetId === a.id); mine.forEach((l) => linked.add(l.id));
    out.push({ key: `asset:${a.id}`, kind: asKind(a.kind), label: a.name ?? "", value: rate === 0 ? null : r2(assetValueAt(a, at) * rate), debt: r2(debtRemaining(mine, at)),
      loanIds: mine.map((l) => l.id), href: `/patrimoine/actifs/${a.id}`, incomplete: rate === 0 });
  }
  for (const l of loans) {
    if (linked.has(l.id)) continue;
    const debt = r2(debtRemaining([l], at)); if (debt <= 0) continue;
    out.push({ key: `loan:${l.id}`, kind: "loan", label: l.name ?? "", value: 0, debt, loanIds: [l.id], href: `/patrimoine/prets/${l.id}`, incomplete: false });
  }
  const size = (l: WealthLine) => (l.kind === "loan" ? -1 : l.value ?? 0);
  return out.sort((a, b) => size(b) - size(a) || b.debt - a.debt);
}
/** Vue d'un prénom : la mise en commun tombe-t-elle entre ces deux fins de mois ? */
export function poolsBetween(d: WealthData, from: YM, to: YM): boolean {
  if (d.balances.some((b) => b.ownEnd !== undefined && b.year === to.year && b.month === to.month)) return true;
  const day = d.privateInvestments.find((a) => a.sharedFrom)?.sharedFrom ?? d.debts.find((l) => l.sharedFrom)?.sharedFrom;
  return !!day && dayText(monthEnd(from.year, from.month)) < day && day <= dayText(monthEnd(to.year, to.month));
}
const fixShares = (d: WealthData, day: string): WealthData => ({ ...d, privateInvestments: d.privateInvestments.map((a) => (a.sharedFrom ? { ...a, sharedFrom: day } : a)), debts: d.debts.map((l) => (l.sharedFrom ? { ...l, sharedFrom: day } : l)) });
/** Mêmes données avec les parts d'aujourd'hui à toutes les dates. */
export const withCurrentShares = (d: WealthData) => fixShares(d, "0001-01-01");
/** Mêmes données avec les parts d'avant la mise en commun à toutes les dates (et le solde d'avant pour le mois `at`). */
export function withPastShares(d: WealthData, at: YM): WealthData {
  return { ...fixShares(d, "9999-12-31"), balances: d.balances.map((b) => (b.ownEnd !== undefined && b.year === at.year && b.month === at.month ? { year: b.year, month: b.month, endBalance: b.ownEnd } : b)) };
}
export type YM = { year: number; month: number };
export type WealthMoves = { from: YM; to: YM; net: number; saved: number | null; revalued: number | null; repaid: number; /** vue d'un prénom, mois de la mise en commun : ce qui passe au couple ou en vient */ pooled: number; missing: string[] };
/**
 * Pourquoi le patrimoine net a bougé entre la fin de deux mois : Δ net = épargné + valeur des actifs + dettes remboursées (exact).
 *  • Dettes remboursées = capital remboursé (un prêt pris pendant la période n'est ni un gain ni une perte).
 *  • Valeur des actifs = effet des cours (lib/savings.marketEffect, mois par mois), actions reçues de l'employeur, évolution des actifs saisis.
 *  • Épargné = le reste : variation des comptes + argent placé + achats d'actifs − emprunts.
 *  • Mise en commun (vue d'un prénom, le mois où elle a lieu) : à part, ni épargne ni gain. Le reste se mesure avec les parts d'avant.
 * null si l'un des deux soldes manque ; cours manquant → épargné et valeur inconnus (jamais 0).
 */
export function wealthMoves(all: WealthData, from: YM, to: YM, employerReceived: (y: number, m: number) => number, now: Date = new Date()): WealthMoves | null {
  // La mise en commun tombe entre les deux dates : la fin de période est d'abord mesurée avec les parts d'avant
  if (poolsBetween(all, from, to)) {
    const m = wealthMoves(withPastShares(all, to), from, to, employerReceived, now); const c = liquidBalanceOfMonth(all.balances, to.year, to.month); if (!m || c == null) return null;
    const net = r2(wealthAt(all, valueDate(to.year, to.month, now), c).netWorthMarket - wealthAt(all, valueDate(from.year, from.month, now), liquidBalanceOfMonth(all.balances, from.year, from.month)!).netWorthMarket);
    return { ...m, net, pooled: r2(net - m.net) };
  }
  const d = all; const c0 = liquidBalanceOfMonth(d.balances, from.year, from.month), c1 = liquidBalanceOfMonth(d.balances, to.year, to.month);
  if (c0 == null || c1 == null) return null;
  const t0 = valueDate(from.year, from.month, now), t1 = valueDate(to.year, to.month, now);
  if (t1 <= t0) return null;
  const w0 = wealthAt(d, t0, c0), w1 = wealthAt(d, t1, c1); const net = r2(w1.netWorthMarket - w0.netWorthMarket);
  const borrowed = d.debts.filter((l) => !startedBy(l, t0) && startedBy(l, t1)).reduce((s, l) => s + l.amount, 0);
  const repaid = r2(w0.debts + borrowed - w1.debts);
  let assets = 0;
  for (const a of d.privateInvestments) {
    const r = rateOf(d.rates, a.currency); if (r === 0) continue; const share = pctAt(a, t1) / 100;
    const o0 = ownedAt(a, t0), o1 = ownedAt(a, t1); const paid = a.amountInvested * share;
    const received = () => (a as { closedAmount?: number | null }).closedAmount ?? assetValueAt(a, new Date(a.closedAt!));
    if (o0 && o1) assets += (assetValueAt(a, t1) - assetValueAt(a, t0)) * r;
    else if (o1) assets += (assetValueAt(a, t1) - paid) * r;
    else if (o0) assets += (received() - assetValueAt(a, t0)) * r;
    else if (a.closedAt && a.startDate && Date.parse(a.startDate) > t0.getTime() && Date.parse(a.closedAt) <= t1.getTime()) assets += (received() - paid) * r;
  }
  let market: number | null = 0; const missing = new Set(w1.unlistedExcluded);
  for (let k = from.year * 12 + from.month; k < to.year * 12 + to.month; k++) {
    const y = Math.floor(k / 12), m = (k % 12) + 1;
    const mk = marketEffect(d.transactions as Parameters<typeof marketEffect>[0], d.instruments as Parameters<typeof marketEffect>[1], d.histories as Parameters<typeof marketEffect>[2], d.rates, y, m);
    mk.missing.forEach((x) => missing.add(x));
    market = market == null || mk.value == null ? null : market + mk.value + employerReceived(y, m);
  }
  const revalued = market == null ? null : r2(market + assets);
  return { from, to, net, pooled: 0, saved: revalued == null ? null : r2(net - revalued - repaid), revalued, repaid, missing: Array.from(missing) };
}
