// Deux comptes fictifs, communs aux tests du compte à deux.
import { viewContext, type Choices, type Dataset, type Row } from "@/lib/couple/dataset";
import type { Member } from "@/lib/couple/names";
import { viewResult } from "@/lib/couple/viewRows";
import { headlineWealth, type WealthData } from "@/lib/finance/wealth";

export const C: Member = { id: "camille", name: "Camille" }, S: Member = { id: "sacha", name: "Sacha" };
export const ids = () => { let n = 0; return () => `n${++n}`; };
export const empty = (): Dataset => ({ categories: [], balances: [], entries: [], days: [], planned: [], fixedCosts: [], instruments: [], prices: [], transactions: [], dividends: [], assets: [], debts: [], accounts: [], goals: [], monthFlows: [], versions: [], drivers: [], events: [], scenarios: [], planSettings: null, preferences: null });
export const cat = (id: string, group: string, name: string, x: Row = {}) => ({ id, group, name, order: 0, expiresAt: null, monthlyBudget: null, defaultAmount: null, softLimit: null, archivedBudget: null, archived: false, isInvestment: false, isAdjustment: false, pillar: null, ...x });
export const entry = (id: string, year: number, month: number, group: string, category: string, amount: number, x: Row = {}) => ({ id, year, month, group, category, subCategory: "", amount, undated: null, tags: [], projectId: null, projectLineId: null, transactionId: null, ...x });
export const bal = (year: number, month: number, endBalance: number | null, accountBalances: Row | null = null) => ({ id: `b${year}${month}${endBalance}`, year, month, startBalance: null, endBalance, accountBalances, confirmedAt: null });
export const asset = (id: string, name: string, amountInvested: number, x: Row = {}) => ({ id, name, kind: "real_estate", amountInvested, currency: "EUR", startDate: "2020-01-15T00:00:00.000Z", evolutionPct: null, ownershipPct: 100, closedAt: null, closedAmount: null, valuations: [], ...x });
export const loan = (id: string, name: string, amount: number, x: Row = {}) => ({ id, name, type: "house", startDate: "2020-01-15T00:00:00.000Z", amount, interestRatePct: 2, durationMonths: 240, monthlyPayment: Math.round(amount * 0.0050588 * 100) / 100, assetId: null, linkedCategoryId: null, prepayments: [], ...x });
export const tx = (id: string, date: string, type: string, quantity: number, unitPrice: number, instrumentId: string, x: Row = {}) => ({ id, date: `${date}T12:00:00.000Z`, ticker: "ETF", type, quantity, unitPrice, amount: quantity * unitPrice, currency: "EUR", fees: 0, tob: 0, otherTaxes: 0, reyndersTax: 0, cgtWithheld: 0, instrumentId, acquisitionType: "purchase", lotStatus: null, ...x });

export function couple(): [Dataset, Dataset] {
  const a = empty(), b = empty();
  a.categories = [cat("ca1", "revenus", "Salaire"), cat("ca2", "fixes", "Loyer", { monthlyBudget: 600 }), cat("ca3", "variables", "Courses", { pillar: "essentiel" }), cat("ca4", "fixes", "Assurance"), cat("ca5", "revenus", "Prime")];
  b.categories = [cat("cb1", "revenus", "Salaire"), cat("cb2", "fixes", "loyer", { monthlyBudget: 400 }), cat("cb3", "variables", "Courses"), cat("cb4", "fixes", "Assurance"), cat("cb5", "variables", "Sport")];
  a.entries = [entry("ea1", 2026, 11, "revenus", "Salaire", 3000), entry("ea2", 2026, 11, "fixes", "Loyer", 600), entry("ea3", 2026, 11, "variables", "Courses", 250.5), entry("ea4", 2026, 11, "fixes", "Assurance", 80), entry("ea5", 2026, 10, "revenus", "Salaire", 2900)];
  b.entries = [entry("eb1", 2026, 11, "revenus", "Salaire", 2600), entry("eb2", 2026, 11, "fixes", "loyer", 400), entry("eb3", 2026, 11, "variables", "Courses", 199.5), entry("eb4", 2026, 11, "fixes", "Assurance", 80), entry("eb5", 2026, 11, "variables", "Sport", 45)];
  a.accounts = [{ id: "aa1", name: "Compte courant", balance: 0, categoryIds: [], order: 0 }, { id: "aa2", name: "Compte commun", balance: 0, categoryIds: [], order: 1 }];
  b.accounts = [{ id: "ab1", name: "Compte courant", balance: 0, categoryIds: [], order: 0 }, { id: "ab2", name: "Compte joint", balance: 0, categoryIds: [], order: 1 }];
  a.balances = [bal(2026, 10, 15000), bal(2026, 11, 22000, { aa1: 14000, aa2: 8000 })];
  b.balances = [bal(2026, 11, 17000, { ab1: 9000, ab2: 8000 })];
  a.assets = [asset("sa1", "Maison", 360000)]; b.assets = [asset("sb1", "Habitation", 355000), asset("sb2", "Voiture", 12000, { kind: "vehicle" })];
  a.debts = [loan("la1", "Prêt maison", 240000, { assetId: "sa1" })]; b.debts = [loan("lb1", "Crédit habitation", 240000, { assetId: "sb1" }), loan("lb2", "Prêt auto", 9000, { type: "car", assetId: "sb2" })];
  a.instruments = [{ id: "ia", isin: "IE00B5BMR087", ticker: "ETF", name: "ETF Monde", type: "etf", currency: "EUR" }]; b.instruments = [{ id: "ib", isin: "IE00B5BMR087", ticker: "ETF", name: "ETF Monde", type: "etf", currency: "EUR" }];
  a.transactions = [tx("ta1", "2025-01-10", "achat", 10, 100, "ia")]; b.transactions = [tx("tb1", "2024-01-10", "achat", 10, 50, "ib"), tx("tb2", "2026-06-10", "vente", 4, 120, "ib")];
  a.prices = [{ id: "pa", instrumentId: "ia", date: "2026-11-28T00:00:00.000Z", price: 130, currency: "EUR", source: "market" }]; b.prices = [{ id: "pb", instrumentId: "ib", date: "2026-11-28T00:00:00.000Z", price: 130, currency: "EUR", source: "market" }];
  return [a, b];
}
export const SAME: Choices = { pairs: [{ kind: "asset", a: "sa1", b: "sb1", same: true }, { kind: "loan", a: "la1", b: "lb1", same: true }, { kind: "account", a: "aa2", b: "ab2", same: true }, { kind: "cost", a: "Assurance", b: "Assurance", same: true }], owners: {} };
export const NONE: Choices = { pairs: [], owners: {} };

export const rates = { EUR: 1 } as any; export const NOW = new Date(2026, 11, 15);
export const wealthData = (d: Dataset): WealthData => ({ balances: d.balances as any, transactions: d.transactions as any, instruments: d.instruments as any, rates, privateInvestments: d.assets as any, debts: d.debts as any,
  histories: Object.fromEntries(d.instruments.map((i) => [i.id, d.prices.filter((p) => p.instrumentId === i.id).map((p) => ({ ...p, date: String(p.date).slice(0, 10) }))])) as any });
export const net = (d: Dataset) => headlineWealth(wealthData(d), NOW).netWorthMarket;
/** Ce que l'API renvoie à la vue d'un membre ; `from` : premier mois commun */
export const seen = (d: Dataset, m: Member, from: string | null = null): Dataset => { const c = { ...viewContext(m, d, from), withCommon: false }; const v = (k: string, r: Row[]) => viewResult(k, r, c) as Row[];
  return { ...d, categories: v("Category", d.categories), entries: v("MonthEntry", d.entries), balances: v("MonthBalance", d.balances), assets: v("PrivateInvestment", d.assets), debts: v("Debt", d.debts), transactions: v("Transaction", d.transactions), accounts: v("BankAccount", d.accounts), goals: v("Goal", d.goals), fixedCosts: v("FixedCost", d.fixedCosts), days: v("DayEntry", d.days), planned: v("PlannedItem", d.planned), monthFlows: v("MonthFlow", d.monthFlows) }; };
export const total = (d: Dataset, group: string) => Math.round(d.entries.filter((e) => e.group === group).reduce((a, e) => a + e.amount, 0) * 100) / 100;

