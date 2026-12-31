// Compte à deux : fusion, vue par personne, séparation. Règle vérifiée partout : à deux = Camille + Sacha, au centime.
import { describe, expect, it } from "vitest";
import { pendingOf } from "@/lib/couple/client";
import { mergeDatasets, splitDataset, suggestPairs, viewContext, type Dataset, type Row } from "@/lib/couple/dataset";
import { distinctNames, firstName, shortRevenue, type Member } from "@/lib/couple/names";
import { viewResult } from "@/lib/couple/viewRows";
import { buildLots } from "@/lib/finance/lots";
import { computeWealthEvolution, headlineWealth } from "@/lib/finance/wealth";
import { actualsFromEntries } from "@/lib/fplan/adapters";
import { C, S, NONE, SAME, asset, bal, cat, couple, empty, entry, ids, loan, net, NOW, seen, total, tx, wealthData } from "./couple-fixtures";

describe("fusion : saisie", () => {
  const [a, b] = couple(); const m = mergeDatasets(a, b, SAME, [C, S], ids());
  it("les charges de même nom deviennent une ligne, montants additionnés", () => {
    expect(m.entries.filter((e) => e.category === "Courses")).toHaveLength(1);
    expect(m.entries.find((e) => e.category === "Courses")!.amount).toBe(450);
    expect(m.entries.filter((e) => /loyer/i.test(e.category)).map((e) => [e.category, e.amount])).toEqual([["Loyer", 1000]]);
    expect(m.categories.filter((c) => /loyer/i.test(c.name)).map((c) => [c.name, c.monthlyBudget, c.ownerId])).toEqual([["Loyer", 1000, null]]);
  });
  it("une charge confirmée comme la même n'est comptée qu'une fois ; sans confirmation, elle s'additionne", () => {
    expect(m.entries.find((e) => e.category === "Assurance")!.amount).toBe(80);
    expect(mergeDatasets(a, b, NONE, [C, S], ids()).entries.find((e) => e.category === "Assurance")!.amount).toBe(160);
  });
  it("les revenus restent séparés par prénom", () => {
    expect(m.categories.filter((c) => c.group === "revenus").map((c) => [c.name, c.ownerId])).toEqual([["Salaire Camille", "camille"], ["Prime", "camille"], ["Salaire Sacha", "sacha"]]);
    expect(m.entries.filter((e) => e.group === "revenus" && e.month === 11).map((e) => [e.category, e.amount])).toEqual([["Salaire Camille", 3000], ["Salaire Sacha", 2600]]);
  });
  it("vue séparée : ses revenus en entier, la moitié des charges ; la somme des deux vues = à deux", () => {
    const vc = seen(m, C), vs = seen(m, S);
    expect(total(vc, "revenus")).toBe(5900); expect(total(vs, "revenus")).toBe(2600);
    expect(vc.entries.find((e) => e.group === "revenus")!.category).toBe("Salaire"); // relié à la fiscalité de Camille
    for (const g of ["revenus", "fixes", "variables"]) expect(total(vc, g) + total(vs, g)).toBeCloseTo(total(m, g), 2);
  });
  it("les données d'origine ne changent pas", () => { const [x, y] = couple(); mergeDatasets(x, y, SAME, [C, S], ids()); expect([x, y]).toEqual(couple()); });
});

describe("fusion : patrimoine", () => {
  const [a, b] = couple();
  it("sans doublon confirmé : à deux = la somme des deux comptes", () => {
    // octobre n'est connu que de Camille : la comparaison porte sur le mois connu des deux
    expect(net(mergeDatasets(a, b, NONE, [C, S], ids()))).toBeCloseTo(net(a) + net(b), 2);
  });
  it("maison, prêt et compte commun comptés une fois", () => {
    const m = mergeDatasets(a, b, SAME, [C, S], ids());
    expect(m.assets.map((x) => [x.name, x.ownerId])).toEqual([["Maison", null], ["Voiture", "sacha"]]);
    expect(m.debts.map((x) => [x.name, x.ownerId])).toEqual([["Prêt maison", null], ["Prêt auto", "sacha"]]);
    expect(m.debts[0].assetId).toBe(m.assets[0].id); expect(m.debts[1].assetId).toBe(m.assets[1].id);
    expect(m.balances.find((x) => x.month === 11)!.endBalance).toBe(31000); // 14 000 + 9 000 + 8 000
    expect(m.accounts.map((x) => [x.name, x.ownerId])).toEqual([["Compte courant", "camille"], ["Compte commun", null], ["Compte courant Sacha", "sacha"]]);
    const dup = headlineWealth(wealthData({ ...empty(), balances: [bal(2026, 11, 0)], assets: [b.assets[0]], debts: [b.debts[0]] }), NOW).netWorthMarket;
    expect(net(m)).toBeCloseTo(net(a) + net(b) - dup - 8000, 0);
  });
  it("à deux = vue de Camille + vue de Sacha, aujourd'hui et mois par mois", () => {
    const m = mergeDatasets(a, b, SAME, [C, S], ids());
    expect(net(seen(m, C)) + net(seen(m, S))).toBeCloseTo(net(m), 2);
    const ev = (d: Dataset) => computeWealthEvolution(wealthData(d), "market", NOW).find((p) => p.year === 2026 && p.month === 11)!;
    expect(ev(seen(m, C)).total! + ev(seen(m, S)).total!).toBeCloseTo(ev(m).total!, 2);
  });
  it("propriétaire choisi pendant la fusion", () => {
    const m = mergeDatasets(a, b, { pairs: SAME.pairs, owners: { sb2: null, sa1: "camille" } }, [C, S], ids());
    expect(m.assets.map((x) => x.ownerId)).toEqual(["camille", null]);
    expect(net(seen(m, C)) + net(seen(m, S))).toBeCloseTo(net(m), 2);
  });
  it("solde inconnu chez l'un : total à deux inconnu, jamais compté pour 0", () => {
    const m = mergeDatasets(a, b, SAME, [C, S], ids()); const oct = m.balances.find((x) => x.month === 10)!;
    expect(oct.endBalance).toBeNull();
    expect(seen(m, C).balances.find((x) => x.month === 10)!.endBalance).toBe(15000); // connu dans la vue de Camille
  });
  it("compte commun détaillé chez l'un, noyé dans le total de l'autre : total inconnu plutôt que doublé", () => {
    const [x, y] = couple(); y.balances = [bal(2026, 11, 17000)];
    expect(mergeDatasets(x, y, SAME, [C, S], ids()).balances.find((r) => r.month === 11)!.endBalance).toBeNull();
  });
  it("sans aucun compte : le total saisi devient « Comptes de Sacha »", () => {
    const [x, y] = couple(); y.accounts = []; y.balances = [bal(2026, 11, 17000)];
    const m = mergeDatasets(x, y, { ...SAME, pairs: [] }, [C, S], ids());
    expect(m.accounts.at(-1)).toMatchObject({ name: "Comptes de Sacha", ownerId: "sacha" });
    expect(m.balances.find((r) => r.month === 11)!.endBalance).toBe(39000); expect(seen(m, S).balances.find((r) => r.month === 11)!.endBalance).toBe(17000);
  });
  it("avec un compte neuf : le patrimoine passé reste celui de l'autre, jamais « à compléter » ; un compte sans solde, lui, reste inconnu", () => {
    const [x] = couple(); x.balances[1].confirmedAt = "2026-11-30T10:00:00.000Z"; x.balances[1].startBalance = 15000;
    for (const [l, r] of [[x, empty()], [empty(), x]] as [Dataset, Dataset][]) {
      const m = mergeDatasets(l, r, NONE, l === x ? [C, S] : [S, C], ids());
      expect(m.balances.map((b) => b.endBalance)).toEqual([15000, 22000]); expect(m.balances[1]).toMatchObject({ startBalance: 15000, confirmedAt: "2026-11-30T10:00:00.000Z" });
      expect(m.accounts.filter((q) => q.ownerId === "sacha").map((q) => q.name)).toEqual(["Comptes de Sacha"]); // où noter les siens
      expect(net(m)).toBeCloseTo(net(x), 2); expect(seen(m, S).balances.every((b) => b.endBalance == null)).toBe(true);
    }
    const y = empty(); y.accounts = [{ id: "ab1", name: "Compte courant", balance: 0, categoryIds: [], order: 0 }];
    expect(mergeDatasets(x, y, NONE, [C, S], ids()).balances.map((b) => b.endBalance)).toEqual([null, null]);
  });
  it("part détenue : deux moitiés du même bien font 100 %", () => {
    const [x, y] = couple(); x.assets[0].ownershipPct = 50; y.assets[0].ownershipPct = 50;
    expect(mergeDatasets(x, y, SAME, [C, S], ids()).assets[0].ownershipPct).toBe(100);
  });
});

describe("placements", () => {
  it("un seul titre par ISIN ; les ventes de Sacha consomment les titres de Sacha", () => {
    const [a, b] = couple(); const m = mergeDatasets(a, b, SAME, [C, S], ids());
    expect(m.instruments).toHaveLength(1); expect(m.prices).toHaveLength(1);
    const { lots, sales } = buildLots(m.transactions as any);
    expect(sales[0].result).toBeCloseTo(4 * 120 - 4 * 50, 2); expect(lots.find((l) => l.ownerId === "camille")!.remaining).toBe(10);
  });
  it("vente au nom de l'un de titres à l'autre : comptée quand même", () => {
    const { lots } = buildLots([tx("1", "2025-01-01", "achat", 5, 10, "i", { ownerId: "camille" }), tx("2", "2025-02-01", "vente", 5, 12, "i", { ownerId: "sacha" })] as any);
    expect(lots[0].remaining).toBe(0);
  });
  it("compte seul : attribution inchangée", () => {
    const t = [tx("1", "2024-01-01", "achat", 5, 10, "i"), tx("2", "2024-06-01", "achat", 5, 20, "i"), tx("3", "2025-01-01", "vente", 7, 30, "i")] as any;
    expect(buildLots(t).lots.map((l) => l.remaining)).toEqual([0, 3]); expect(buildLots(t, { methods: { i: "lifo" } }).lots.map((l) => l.remaining)).toEqual([3, 0]);
  });
});

describe("projets et montants datés", () => {
  it("la part liée à un projet reste au projet, sans y ajouter la dépense de l'autre", () => {
    const [a, b] = couple(); a.goals = [{ id: "ga", name: "Mariage", type: "project", status: "funding", archived: false, targetAmount: 5000, lines: [], contributions: [], sources: null }];
    a.entries.push(entry("ea9", 2026, 11, "variables", "Restaurant", 100, { projectId: "ga" })); b.entries.push(entry("eb9", 2026, 11, "variables", "Restaurant", 50));
    const m = mergeDatasets(a, b, SAME, [C, S], ids()); const e = m.entries.find((x) => x.category === "Restaurant")!;
    expect([e.amount, e.undated, e.projectId]).toEqual([150, 50, null]);
    expect(m.days.map((d) => [d.date, d.amount, d.projectId])).toEqual([["2026-11-30", 100, m.goals[0].id]]);
  });
  it("total du mois = sans date + lignes datées, après fusion", () => {
    const [a, b] = couple(); a.entries[2] = entry("ea3", 2026, 11, "variables", "Courses", 250, { undated: 100 }); a.days = [{ id: "d1", date: "2026-11-03", year: 2026, month: 11, group: "variables", category: "Courses", subCategory: "", amount: 150, projectId: null, projectLineId: null, accountId: "aa2", fixedCostId: null }];
    const m = mergeDatasets(a, b, SAME, [C, S], ids()); const e = m.entries.find((x) => x.category === "Courses")!;
    expect(e.undated + m.days[0].amount).toBeCloseTo(e.amount, 2); expect(m.days[0].accountId).toBe(m.accounts[1].id);
  });
});

describe("plan", () => {
  const line = (key: string, group: string, label: string, cells: Row[], x: Row = {}) => ({ id: key, key, group, label, parentKey: null, person: null, method: "run_rate", methodOverridden: false, phasing: { kind: "even" }, sourceKind: "category", sourceId: label, order: 0, cells, ...x });
  const cell = (year: number, refValue: number | null, userValue: number | null = null) => ({ year, refValue, userValue, overridden: userValue != null, note: null, baseRefAtOverride: null, months: Array(12).fill((userValue ?? refValue)! / 12) });
  const version = (lines: Row[]) => ({ id: "v", label: "Plan 2027", type: "plan", status: "active", baseYear: 2027, horizon: 3, asOfYear: 2026, asOfMonth: 11, createdAt: "2026-12-01", settingsSnapshot: {}, checks: null, lines });
  it("plans actifs réunis : charges additionnées, revenus par personne ; à deux = somme des vues", () => {
    const [a, b] = couple();
    a.versions = [version([line("var:cat:Courses", "variables", "Courses", [cell(2027, 3000, 3600)]), line("rev:cat:Salaire", "revenus", "Salaire", [cell(2027, 36000)])])];
    b.versions = [version([line("var:cat:Courses", "variables", "Courses", [cell(2027, 2400)]), line("rev:cat:Salaire", "revenus", "Salaire", [cell(2027, 31200)])])];
    const m = mergeDatasets(a, b, SAME, [C, S], ids()); const v = m.versions[0];
    expect(v.lines.map((l: Row) => [l.key, l.cells[0].refValue, l.cells[0].userValue])).toEqual([["var:cat:Courses", 5400, 6000], ["rev:cat:Salaire Camille", 36000, null], ["rev:cat:Salaire Sacha", 31200, null]]);
    const lines = (o: Member) => (viewResult("PlanVersion", v, viewContext(o, m)) as Row).lines as Row[];
    expect(lines(C).map((l) => [l.key, l.cells[0].userValue ?? l.cells[0].refValue])).toEqual([["var:cat:Courses", 3000], ["rev:cat:Salaire", 36000]]);
  });
  it("salaire de l'un saisi, pas encore celui de l'autre : le second est inconnu, pas 0", () => {
    const entries = [entry("1", 2026, 1, "revenus", "Salaire Camille", 3000), entry("2", 2026, 1, "revenus", "Salaire Sacha", 2600), entry("3", 2026, 2, "revenus", "Salaire Camille", 3000)] as any;
    const p = actualsFromEntries({ entries, balances: [], asOf: { year: 2026, month: 2 }, categories: [{ name: "Salaire Camille", group: "revenus", ownerId: "camille" }, { name: "Salaire Sacha", group: "revenus", ownerId: "sacha" }] });
    expect(p.actuals["rev:cat:Salaire Sacha"].filter((x) => x.year === 2026).map((x) => x.amount)).toEqual([2600, null]);
  });
});

describe("séparation", () => {
  it("chacun repart avec les chiffres de sa vue, sans propriétaire", () => {
    const [a, b] = couple(); const m = mergeDatasets(a, b, SAME, [C, S], ids());
    for (const who of [C, S]) {
      const own = splitDataset(m, who, ids()); expect(net(own)).toBeCloseTo(net(seen(m, who)), 2);
      for (const g of ["revenus", "fixes", "variables"]) expect(total(own, g)).toBeCloseTo(total(seen(m, who), g), 2);
      expect([...own.assets, ...own.debts, ...own.accounts, ...own.transactions, ...own.categories].every((r) => r.ownerId === null)).toBe(true);
      expect(own.debts.every((d) => d.assetId && own.assets.some((x) => x.id === d.assetId))).toBe(true);
    }
  });
});

describe("doublons proposés et noms", () => {
  it("bien, prêt, compte commun et charge de même nom sont proposés, jamais appliqués seuls", () => {
    const [a, b] = couple(); expect(suggestPairs(a, b)).toEqual([{ kind: "asset", a: "sa1", b: "sb1" }, { kind: "loan", a: "la1", b: "lb1" }, { kind: "account", a: "aa1", b: "ab1" }, { kind: "account", a: "aa2", b: "ab2" }, { kind: "cost", a: "Loyer", b: "loyer" }, { kind: "cost", a: "Assurance", b: "Assurance" }]);
    expect(mergeDatasets(a, b, NONE, [C, S], ids()).assets).toHaveLength(3);
  });
  it("prénoms", () => {
    expect(firstName({ name: "Camille Dupont" })).toBe("Camille"); expect(firstName({ name: null, email: "sacha.martin@x.be" })).toBe("Sacha");
    expect(distinctNames([{ id: "1", name: "Alex A" }, { id: "2", name: "Alex B" }]).map((x) => x.name)).toEqual(["Alex", "Alex 2"]);
    expect(shortRevenue("Salaire Camille", "Camille")).toBe("Salaire"); expect(shortRevenue("Camille", "Camille")).toBe("Camille");
  });
});

describe("pas encore à deux : l'état est visible", () => {
  const people = [C, S], base = { me: "camille", members: null, spaceId: null };
  it("proposition envoyée, reçue, fusion prévue ; rien pour un compte seul ou déjà à deux", () => {
    const h = (o: object) => ({ people, requestedBy: "camille", from: "2027-01", confirmed: false, ...o });
    expect(pendingOf({ ...base, household: h({}) })).toEqual({ kind: "waiting", name: "Sacha", from: "2027-01" });
    expect(pendingOf({ ...base, household: h({ people: [C] }) })).toMatchObject({ kind: "waiting", name: null });
    expect(pendingOf({ ...base, household: h({ requestedBy: "sacha" }) })).toMatchObject({ kind: "invited", name: "Sacha" });
    expect(pendingOf({ ...base, household: h({ requestedBy: "sacha", confirmed: true }) })).toMatchObject({ kind: "scheduled", from: "2027-01" });
    expect(pendingOf({ ...base, household: h({ requestedBy: null }) })).toBeNull(); expect(pendingOf({ ...base, household: null })).toBeNull();
    expect(pendingOf({ ...base, members: people, spaceId: "e", household: h({}) })).toBeNull();
  });
});
