// Compte à deux : une charge de même intitulé est comptée ensemble, quels que soient son groupe et la façon dont chacun la saisit.
import { describe, expect, it } from "vitest";
import { sameNames } from "@/lib/budget/sameName";
import { occurrencesIn } from "@/lib/calendar/fixedCosts";
import { settleOccurrences } from "@/lib/calendar/month";
import { bothSince } from "@/lib/couple/coverage";
import { mergeDatasets, missingCharges, sameGroup, suggestPairs, type Choices, type Dataset } from "@/lib/couple/dataset";
import { landing } from "@/lib/fplan/landing";
import { byName } from "@/lib/planner/model";
import { uniteEntries } from "@/lib/server/categoryMove";
import { C, S, bal, cat, empty, entry, ids, NONE, seen, total } from "@/tests/couple-fixtures";

const fc = (id: string, category: string, amount: number, x = {}) => ({ id, name: category, category, amount, dayOfMonth: 5, frequency: "monthly", startYear: 2026, startMonth: 1, endDate: null, debtId: null, autoPaid: false, provision: false, confirmed: true, archived: false, ...x });
const months = [9, 10, 11];
/** Camille : loyer planifié 900 et crèche fixe 380. Sacha : loyer saisi 350 chaque mois, crèche variable 90. */
function pair(): [Dataset, Dataset] {
  const a = empty(), b = empty();
  a.categories = [cat("a1", "fixes", "Loyer"), cat("a2", "fixes", "Crèche"), cat("a3", "revenus", "Salaire")]; b.categories = [cat("b1", "fixes", "loyer"), cat("b2", "variables", "creche"), cat("b3", "revenus", "Salaire")];
  a.fixedCosts = [fc("fa", "Loyer", 900)]; a.accounts = [{ id: "acc", name: "Compte", balance: 0, categoryIds: ["a2"], order: 0 }];
  a.entries = months.flatMap((m) => [entry(`l${m}`, 2026, m, "fixes", "Loyer", 900), entry(`c${m}`, 2026, m, "fixes", "Crèche", 380), entry(`s${m}`, 2026, m, "revenus", "Salaire", 3000)]);
  b.entries = months.flatMap((m) => [entry(`m${m}`, 2026, m, "fixes", "loyer", 350), entry(`d${m}`, 2026, m, "variables", "creche", 90), entry(`t${m}`, 2026, m, "revenus", "Salaire", 2500)]);
  a.balances = months.map((m) => bal(2026, m, 1000)); b.balances = months.map((m) => bal(2026, m, 1000));
  return [a, b];
}
const merge = (c: Choices = NONE, from: string | null = "2026-12") => { const [a, b] = pair(); return mergeDatasets(a, b, c, [C, S], ids(), from); };
const occ = (costs: any[], m = 12) => occurrencesIn(costs, 2026, m);

describe("même intitulé, groupe différent", () => {
  it("fixe chez l'un, variable chez l'autre : une seule charge fixe, montants réunis, total inchangé", () => {
    const m = merge(); const c = m.entries.filter((e) => e.category === "Crèche");
    expect(m.categories.filter((x) => x.group !== "revenus").map((x) => `${x.group} ${x.name}`)).toEqual(["fixes Loyer", "fixes Crèche"]);
    expect(c.map((e) => [e.group, e.amount])).toEqual([["fixes", 470], ["fixes", 470], ["fixes", 470]]); expect(total(m, "fixes") + total(m, "variables")).toBe(3 * (900 + 380 + 350 + 90));
  });
  it("chacun retrouve ses montants d'avant dans sa vue", () => { const m = merge(); expect([C, S].map((p) => seen(m, p, "2026-12").entries.filter((e) => e.category === "Crèche").map((e) => e.amount))).toEqual([[380, 380, 380], [90, 90, 90]]); });
  it("qui a volontairement le même nom dans les deux groupes les garde ; les comptes d'origine ne changent pas", () => {
    const [a, b] = pair(); a.categories.push(cat("a9", "variables", "Crèche")); expect(sameGroup(a, b)[1]).toBe(b); expect(pair()).toEqual((() => { const p = pair(); mergeDatasets(p[0], p[1], NONE, [C, S], ids(), "2026-12"); return p; })());
  });
  it("proposée à la confirmation comme les autres charges de même nom", () => { const [a, b] = pair(); expect(suggestPairs(a, b)).toEqual([{ kind: "cost", a: "Loyer", b: "loyer" }, { kind: "cost", a: "Crèche", b: "creche" }]);
    const once = merge({ pairs: [{ kind: "cost", a: "Crèche", b: "creche", same: true }], owners: {} }); expect(once.entries.find((e) => e.category === "Crèche")!.amount).toBe(380); });
  it("les catégories d'un compte suivent leur nouvel identifiant", () => { const m = merge(); expect(m.accounts[0].categoryIds).toEqual([m.categories.find((c) => c.name === "Crèche")!.id]); });
});

describe("même charge, planifiée par l'un et saisie par l'autre", () => {
  it("les deux loyers sont dus dès le premier mois commun", () => {
    const m = merge(); expect(m.fixedCosts.map((f) => [f.category, f.amount, f.pastOwnerId, f.startYear, f.startMonth])).toEqual([["Loyer", 900, "camille", 2026, 1], ["Loyer", 350, "sacha", 2026, 12]]);
    const o = settleOccurrences(occ(m.fixedCosts), [], []); expect(o.reduce((s, x) => s + x.amount, 0)).toBe(1250);
    // Avant la mise en commun, rien ne s'ajoute aux mois passés
    expect(occ(m.fixedCosts, 11).length).toBe(1);
  });
  it("le loyer de l'un, saisi dans le total du mois, ne fait pas passer celui de l'autre pour payé", () => {
    const o = settleOccurrences(occ(merge().fixedCosts), [], [{ group: "fixes", category: "Loyer", subCategory: "", amount: 900, undated: null } as any]);
    expect(o.map((x) => [x.amount, x.paid])).toEqual([[900, true], [350, false]]);
  });
  it("la même charge saisie des deux côtés (confirmée) n'est pas planifiée deux fois ; planifiée par les deux : rien à compléter", () => {
    expect(merge({ pairs: [{ kind: "cost", a: "Loyer", b: "loyer", same: true }], owners: {} }).fixedCosts.length).toBe(1);
    const [a, b] = pair(); b.fixedCosts = [fc("fb", "loyer", 350)]; const m = mergeDatasets(a, b, NONE, [C, S], ids(), "2026-12"); expect(m.fixedCosts.length).toBe(2); expect(missingCharges(m, [C, S], "2026-12")).toEqual([]);
  });
  it("comptes déjà réunis : même résultat, calculé sur l'espace commun", () => { const old = merge(NONE, null); expect(old.fixedCosts.length).toBe(1); expect(missingCharges(old, [C, S], "2026-12").map((f) => [f.category, f.amount, f.pastOwnerId])).toEqual([["Loyer", 350, "sacha"]]); });
});

describe("lignes de même intitulé", () => {
  it("à réunir : casse, accents et groupe ignorés ; gardées séparées si demandé ; jamais les revenus", () => {
    const cats = [{ id: "1", name: "Crèche", group: "variables" }, { id: "2", name: "creche ", group: "fixes" }, { id: "3", name: "Salaire", group: "revenus" }, { id: "4", name: "Salaire", group: "revenus" }];
    expect(sameNames(cats).map((t) => [t.keep.id, t.drop.id])).toEqual([["2", "1"]]); expect(sameNames(cats, ["creche"])).toEqual([]);
  });
  it("la liste du mois montre une ligne par intitulé", () => { expect(byName([{ key: "a", name: "Loyer" }, { key: "b", name: "Internet" }, { key: "c", name: "loyer" }]).map((g) => [g.name, g.items.length])).toEqual([["Loyer", 2], ["Internet", 1]]); });
  it("deux totaux du même mois s'additionnent, la dépense d'un projet reste au projet", () => {
    expect(uniteEntries({ amount: 100, undated: null, tags: ["a"] }, { amount: 50, undated: 20, tags: ["b"] }).data).toMatchObject({ amount: 150, undated: 120, tags: ["a", "b"] });
    const r = uniteEntries({ amount: 100, undated: null, projectId: "p" }, { amount: 50, undated: null }); expect(r.pins).toEqual([{ projectId: "p", projectLineId: null, amount: 100, pastOwnerId: null }]); expect(r.data).toMatchObject({ amount: 150, undated: 50, projectId: null });
  });
  it("la part de chacun est gardée quand deux lignes sont réunies", () => { expect(uniteEntries({ amount: 300, undated: null, pastShare: { camille: 1 } }, { amount: 100, undated: null, pastShare: { sacha: 1 } }, ["camille", "sacha"]).data.pastShare).toEqual({ camille: 0.75, sacha: 0.25 }); });
});

describe("plan : mois où une seule personne avait commencé", () => {
  const cats = [{ group: "revenus", name: "Salaire Camille", ownerId: "camille" }]; const e = (year: number, month: number, share: object) => ({ year, month, group: "fixes", category: "Loyer", amount: 10, pastShare: share });
  it("premier mois des deux", () => {
    expect(bothSince([e(2025, 7, { camille: 1 }), e(2025, 10, { sacha: 1 })], cats, ["camille", "sacha"], "2026-12")).toBe("2025-10");
    expect(bothSince([e(2025, 7, { camille: 1 }), e(2025, 7, { sacha: 1 })], cats, ["camille", "sacha"], "2026-12")).toBeNull(); expect(bothSince([e(2025, 7, { camille: 1 })], cats, ["camille", "sacha"], "2026-12")).toBe("2026-12"); expect(bothSince([], cats, ["camille", "sacha"], null)).toBeNull();
  });
  it("ils ne gonflent pas l'estimation : 45 € par mois restent 45 €", () => {
    const line = { key: "var:cat:Sport", group: "variables", label: "Sport", method: "seasonal", phasing: { kind: "seasonal" }, source: { kind: "category", id: "Sport" } } as any; const set = { runRateMonths: 3, incompleteMonths: "exclude", seasonality: true } as any;
    const n1 = Array.from({ length: 6 }, (_, i) => ({ year: 2025, month: i + 7, amount: i < 3 ? 0 : 45, complete: true, partial: i < 3 })); const n = Array.from({ length: 11 }, (_, i) => ({ year: 2026, month: i + 1, amount: 45, complete: true }));
    expect(landing(line, n1, n, [], { year: 2026, month: 11 }, set).landing).toBe(540);
    // Une seule personne depuis toujours : ces mois restent la seule base
    expect(landing(line, [], n.map((a) => ({ ...a, partial: true })), [], { year: 2026, month: 11 }, set).landing).toBe(540);
  });
});
