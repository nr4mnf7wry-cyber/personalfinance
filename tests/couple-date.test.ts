// Compte à deux à partir d'une date : avant, chacun ses chiffres ; après, à deux. La somme des deux vues reste le total.
import { describe, expect, it } from "vitest";
import { beforeAfter } from "@/lib/couple/compare";
import { mergeDatasets, splitDataset, viewContext, type Dataset, type Row } from "@/lib/couple/dataset";
import { nextYm, openingDay, prevYm } from "@/lib/couple/period";
import { fixedCostsOf, viewResult } from "@/lib/couple/viewRows";
import { computeMonthTotals } from "@/lib/finance/aggregate";
import { computeWealthEvolution, netWorthOfMonth } from "@/lib/finance/wealth";
import { poolsBetween, wealthLinesAt, wealthMoves } from "@/lib/finance/wealthLines";
import { asset, bal, C, couple, entry, ids, loan, NOW, rates, S, SAME, seen, total, wealthData } from "./couple-fixtures";

/** Quatre mois chacun ; Camille met en commun une voiture (avec son prêt) et un compte à partir de novembre 2026. */
function pair(): [Dataset, Dataset] {
  const [a, b] = couple();
  a.assets.push(asset("car", "Voiture C", 20000, { kind: "vehicle", evolutionPct: -10 })); a.debts.push(loan("lcar", "Prêt voiture C", 15000, { type: "car", assetId: "car", interestRatePct: 1 }));
  a.accounts.push({ id: "aa3", name: "Épargne C", balance: 0, categoryIds: [], order: 2 });
  a.balances = [8, 9, 10, 11].map((m) => bal(2026, m, 20000 + m * 100, { aa1: 5000 + m * 50, aa2: 8000, aa3: 7000 + m * 50 })); b.balances = [8, 9, 10, 11].map((m) => bal(2026, m, 15000 + m * 200, { ab1: 7000 + m * 200, ab2: 8000 }));
  a.entries.push(entry("ea6", 2026, 10, "variables", "Courses", 240.35), entry("ea7", 2026, 10, "fixes", "Loyer", 600), entry("ea8", 2026, 10, "fixes", "Assurance", 80)); b.entries.push(entry("eb6", 2026, 10, "variables", "Courses", 310.4), entry("eb7", 2026, 10, "revenus", "Salaire", 2500), entry("eb8", 2026, 10, "fixes", "Assurance", 80));
  return [a, b];
}
const OWN = { ...SAME, owners: { car: null, lcar: null, aa3: null } };
const FROM = "2026-11";
const at = (d: Dataset, m: number) => d.entries.filter((e) => e.month === m);
const sum = (d: Dataset, m: number, g: string) => total({ ...d, entries: at(d, m) }, g);
const months = (d: Dataset) => computeMonthTotals(d.entries as any, d.balances as any, d.transactions as any, rates);

describe("mois", () => {
  it("précédent, suivant, jour d'ouverture", () => {
    expect([prevYm("2026-01"), nextYm("2026-12"), openingDay("2026-03"), openingDay("2024-03"), openingDay("2026-01")]).toEqual(["2025-12", "2027-01", "2026-02-28", "2024-02-29", "2025-12-31"]);
  });
});

describe("saisie", () => {
  const [a, b] = pair(); const m = mergeDatasets(a, b, OWN, [C, S], ids()); const vc = seen(m, C, FROM), vs = seen(m, S, FROM);
  it("avant : chacun exactement ses dépenses ; après : la moitié du total", () => {
    expect(at(vc, 10).find((e) => e.category === "Courses")!.amount).toBe(240.35); expect(at(vs, 10).find((e) => e.category === "Courses")!.amount).toBe(310.4);
    expect(at(vc, 10).find((e) => e.category === "Loyer")!.amount).toBe(600); expect(at(vs, 10).some((e) => e.category === "Loyer")).toBe(false); // loyer d'octobre : seulement Camille
    expect(at(vc, 11).find((e) => e.category === "Courses")!.amount).toBe(225); expect(at(vs, 11).find((e) => e.category === "Loyer")!.amount).toBe(500);
  });
  it("même charge saisie des deux côtés : déjà commune, comptée une fois", () => {
    expect(at(m, 10).find((e) => e.category === "Assurance")!.amount).toBe(80); expect(at(vc, 10).find((e) => e.category === "Assurance")!.amount).toBe(40); expect(at(vs, 10).find((e) => e.category === "Assurance")!.amount).toBe(40);
  });
  it("la somme des deux vues = à deux, avant comme après", () => {
    for (const mo of [10, 11]) for (const g of ["revenus", "fixes", "variables"]) expect(sum(vc, mo, g) + sum(vs, mo, g)).toBeCloseTo(sum(m, mo, g), 2);
  });
  it("lignes datées : la part de chacun = son montant sans date + ses lignes", () => {
    const [x, y] = pair(); const day = (id: string, amount: number) => ({ id, date: "2026-10-05", year: 2026, month: 10, group: "variables", category: "Courses", subCategory: "", amount, note: null, projectId: null, projectLineId: null, accountId: null, fixedCostId: null });
    Object.assign(x.entries.find((e) => e.id === "ea6")!, { amount: 240.35, undated: 200 }); x.days = [day("d1", 40.35)]; Object.assign(y.entries.find((e) => e.id === "eb6")!, { amount: 310.4, undated: 0 }); y.days = [day("d2", 310.4)];
    const d = mergeDatasets(x, y, OWN, [C, S], ids()); const c = seen(d, C, FROM), s = seen(d, S, FROM);
    expect(at(c, 10).find((e) => e.category === "Courses")).toMatchObject({ amount: 240.35, undated: 200 }); expect(at(s, 10).find((e) => e.category === "Courses")).toMatchObject({ amount: 310.4, undated: 0 });
    expect(c.days.map((e) => e.amount)).toEqual([40.35]); expect(s.days.map((e) => e.amount)).toEqual([310.4]);
    // Sacha corrige ensuite le total d'octobre à deux : la part sans date suit les proportions, les lignes datées restent à chacun
    const line = d.entries.find((e) => e.month === 10 && e.category === "Courses")!; Object.assign(line, { undated: 100, amount: r2(100 + 350.75) });
    expect(at(seen(d, C, FROM), 10).find((e) => e.category === "Courses")!.amount).toBe(140.35); expect(at(seen(d, S, FROM), 10).find((e) => e.category === "Courses")!.amount).toBe(310.4);
  });
  it("le plan lit tous les mois à la règle d'après (montant `common`)", () => {
    const c = { ...viewContext(S, m, FROM), withCommon: true }; const rows = viewResult("MonthEntry", m.entries, c) as Row[]; const loyer = rows.find((e) => e.month === 10 && e.category === "Loyer")!;
    expect(loyer).toMatchObject({ amount: 0, other: true, common: 300 }); expect(rows.find((e) => e.month === 11 && e.category === "Loyer")!.common).toBeUndefined();
  });
  it("sans date de début : commun depuis toujours", () => { expect(at(seen(m, C), 10).find((e) => e.category === "Loyer")!.amount).toBe(300); });
  it("charges fixes d'un mois d'avant : les siennes en entier", () => {
    const rows = [{ amount: 450, pastOwnerId: "camille" }, { amount: 20, pastOwnerId: "sacha" }, { amount: 40, pastOwnerId: null }];
    expect(fixedCostsOf(rows, "camille", FROM, "2026-10").map((r) => r.amount)).toEqual([900, 40]); expect(fixedCostsOf(rows, "camille", FROM, "2026-11")).toBe(rows);
  });
  it("débuts de mois : ceux de chacun avant, jamais 0 si l'un manque", () => {
    const [x, y] = pair(); x.monthFlows = [{ year: 2026, month: 10, fixedConfirmed: 700, expectedIncome: 2900, savingsGoal: 500, startConfirmedAt: null }]; const d = mergeDatasets(x, y, OWN, [C, S], ids());
    expect(d.monthFlows[0]).toMatchObject({ fixedConfirmed: null, savingsGoal: null }); expect(seen(d, C, FROM).monthFlows[0]).toMatchObject({ fixedConfirmed: 700, expectedIncome: 2900, savingsGoal: 500 }); expect(seen(d, S, FROM).monthFlows[0].fixedConfirmed).toBeNull();
  });
});
const r2 = (n: number) => Math.round(n * 100) / 100;

describe("patrimoine", () => {
  const [a, b] = pair(); const m = mergeDatasets(a, b, OWN, [C, S], ids()); const wc = wealthData(seen(m, C, FROM)), ws = wealthData(seen(m, S, FROM)), w = wealthData(m);
  const value = (d: ReturnType<typeof wealthData>, mo: number) => netWorthOfMonth(d, "market", 2026, mo).value!;
  it("à deux = Camille + Sacha à chaque fin de mois", () => {
    const [ec, es, e] = [wc, ws, w].map((d) => computeWealthEvolution(d, "market", NOW).filter((p) => p.total != null)); expect(e.length).toBe(4);
    e.forEach((p, i) => { for (const k of ["total", "liquid", "unlisted", "debts"] as const) expect(ec[i][k]! + es[i][k]!).toBeCloseTo(p[k]!, 1); });
  });
  it("avant : la voiture, son prêt et l'épargne de Camille sont à elle seule ; dès la veille au soir : à deux", () => {
    const alone = wealthData({ ...a, assets: a.assets.filter((x) => x.id !== "sa1"), debts: a.debts.filter((x) => x.id !== "la1") }); const house = wealthData({ ...m, assets: m.assets.slice(0, 1), debts: m.debts.slice(0, 1), balances: [bal(2026, 9, 0)], transactions: [] });
    expect(value(wc, 9)).toBeCloseTo(value(alone, 9) + value(house, 9) / 2 - 4000, 1); // maison, son prêt et compte commun (8 000) étaient déjà aux deux
    expect(wc.balances.find((x) => x.month === 9)!.endBalance).toBe(5450 + 4000 + 7450); expect(wc.balances.find((x) => x.month === 10)).toMatchObject({ endBalance: 5500 + 4000 + 3750, ownEnd: 5500 + 4000 + 7500 });
    expect(ws.balances.find((x) => x.month === 9)!.endBalance).toBe(8800 + 4000); expect(ws.balances.find((x) => x.month === 11)!.endBalance).toBe(9200 + 4000 + 3775);
  });
  it("épargne : la mise en commun n'en est pas ; la somme des deux = à deux chaque mois", () => {
    const [tc, ts, t] = [seen(m, C, FROM), seen(m, S, FROM), m].map(months); const e = (l: ReturnType<typeof months>, mo: number) => l.find((x) => x.month === mo && x.year === 2026)!.epargne;
    expect(e(tc, 10)).toBeCloseTo(100, 2); expect(e(ts, 10)).toBeCloseTo(200, 2); // octobre : comptes de chacun
    expect(e(tc, 11)).toBeCloseTo(75, 2); expect(e(ts, 11)).toBeCloseTo(225, 2); // novembre : épargne commune partagée
    for (const mo of [10, 11]) expect(e(tc, mo)! + e(ts, mo)!).toBeCloseTo(e(t, mo)!, 2);
  });
  it("ce qui a bougé : la mise en commun à part, et elle s'annule entre les deux", () => {
    const none = () => 0; const from = { year: 2026, month: 9 }, to = { year: 2026, month: 10 }, next = { year: 2026, month: 11 };
    const [c, s, t] = [wc, ws, w].map((d) => wealthMoves({ ...d, histories: Object.fromEntries(Object.keys(d.histories).map((k) => [k, [{ date: "2026-08-01", price: 130, currency: "EUR", source: "manual" }]])) as any }, from, to, none, NOW)!);
    expect(poolsBetween(wc, from, to)).toBe(true); expect(poolsBetween(wc, to, next)).toBe(false); expect(c.pooled).toBeLessThan(-3000); expect(c.pooled + s.pooled).toBeCloseTo(0, 1); expect(t.pooled).toBe(0);
    for (const x of [c, s]) expect(x.saved! + x.revalued! + x.repaid + x.pooled).toBeCloseTo(x.net, 1);
    for (const k of ["saved", "revalued", "repaid", "net"] as const) expect(c[k]! + s[k]!).toBeCloseTo(t[k]!, 1);
    expect(c.saved).toBeCloseTo(100, 1); expect(wealthMoves(wc, to, next, none, NOW)!.pooled).toBe(0);
  });
  it("bien passé à l'autre : plus rien après, tout avant", () => {
    const d = mergeDatasets(a, b, { ...SAME, owners: { car: "sacha", lcar: "sacha" } }, [C, S], ids()); const c = wealthData(seen(d, C, FROM)), s = wealthData(seen(d, S, FROM)), t = wealthData(d);
    for (const mo of [9, 10, 11]) expect(value(c, mo) + value(s, mo)).toBeCloseTo(value(t, mo), 1);
    const car = (x: ReturnType<typeof wealthData>, mo: number) => { const at = new Date(2026, mo, 0, 23, 59, 59); const l = wealthLinesAt(x, at, 0, new Set()).find((q) => q.label === "Voiture C"); return l ? [l.value! > 0, l.debt > 0] : null; };
    expect([9, 10, 11].map((mo) => car(c, mo))).toEqual([[true, true], null, null]); expect([9, 10, 11].map((mo) => car(s, mo))).toEqual([null, [true, true], [true, true]]);
  });
});

describe("séparation après une date de début", () => {
  it("chacun garde ses dépenses d'avant et la moitié d'après, sans trace du compte à deux", () => {
    const [a, b] = pair(); const m = mergeDatasets(a, b, OWN, [C, S], ids()); const c = splitDataset(m, C, ids(), FROM), s = splitDataset(m, S, ids(), FROM);
    expect(at(c, 10).find((e) => e.category === "Courses")!.amount).toBe(240.35); expect(at(c, 11).find((e) => e.category === "Courses")!.amount).toBe(225);
    for (const mo of [10, 11]) for (const g of ["revenus", "fixes", "variables"]) expect(sum(c, mo, g) + sum(s, mo, g)).toBeCloseTo(sum(m, mo, g), 2);
    const extra = ["common", "other", "pastShare", "pastOwnerId", "past", "ownEnd", "sharedFrom", "pastPct", "pastFactor", "nowFactor"]; for (const rows of [c.entries, c.days, c.balances, c.assets, c.debts, c.accounts, c.monthFlows, c.fixedCosts, c.planned]) for (const r of rows) expect(extra.filter((k) => k in r)).toEqual([]);
    // Même part d'un compte ou d'un bien à toutes les dates : pas de marche, et l'épargne passée reste exacte
    expect(c.balances.map((x) => x.endBalance)).toEqual([8, 9, 10, 11].map((k) => 5000 + k * 50 + 4000 + (7000 + k * 50) / 2));
  });
});

describe("avant / après", () => {
  const mo = (month: number, revenus: number, fixes: number, epargne: number | null) => ({ year: 2026, month, revenus, fixes, variables: 0, epargne });
  it("moyennes par mois ; mois en cours et mois vides exclus ; épargne seulement si connue", () => {
    const { before, after } = beforeAfter([mo(1, 3000, 1000, 500), mo(2, 3200, 1200, null), mo(3, 0, 0, null), mo(4, 5000, 1500, 900), mo(5, 5200, 1700, 1100), mo(6, 9999, 9999, 0)], "2026-04", "2026-06");
    expect(before).toMatchObject({ first: "2026-01", last: "2026-02", months: 2, revenus: 3100, fixes: 1100, savings: 500, savingsMonths: 1 }); expect(before!.rate).toBeCloseTo(500 / 3000, 6);
    expect(after).toMatchObject({ first: "2026-04", last: "2026-05", months: 2, revenus: 5100, savings: 1000 });
  });
  it("pas encore de mois complet : inconnu, pas 0", () => { expect(beforeAfter([mo(5, 1, 1, 1), mo(6, 1, 1, 1)], "2026-06", "2026-06").after).toBeNull(); });
});
