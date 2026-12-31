// Fusion prévue plus tard : les mois à deux se voient déjà, en lecture, sans jamais mélanger l'aperçu et son propre compte.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usualLines } from "@/lib/calendar/usual";
import { mergeDatasets, missingCharges } from "@/lib/couple/dataset";
import { C, S, cat, empty, entry, ids, NONE } from "@/tests/couple-fixtures";

const scheduled = { me: "camille", members: null, spaceId: null, household: { people: [C, S], requestedBy: "camille", from: "2027-06", confirmed: true } };
const client = async () => { vi.resetModules(); const c = await import("@/lib/couple/client"); c.applyCouple(scheduled); return c; };

describe("quand la page montre l'aperçu", () => {
  it("Saisie et Ce mois : à partir du premier mois commun, jamais avant", async () => {
    const c = await client(); const on = (ym: string) => { c.setViewMonth(ym); return [c.previewOn("/input"), c.previewOn("/plan")]; };
    expect([on("2026-12"), on("2027-05"), on("2027-06"), on("2028-01")]).toEqual([[false, false], [false, false], [true, true], [true, true]]);
  });
  it("Patrimoine, Placements, Plan annuel, Projection : seulement si on l'a demandé ; Impôts, Vue d'ensemble et réglages : jamais", async () => {
    const c = await client(); const pages = ["/patrimoine", "/patrimoine/investissements", "/plan/annuel", "/plan/projection", "/patrimoine/fiscalite", "/dashboard", "/parametres/foyer", "/plan/analyse", "/input/historique"];
    expect(pages.map((p) => c.previewOn(p))).toEqual(pages.map(() => false)); c.chooseLens("both"); expect(pages.map((p) => c.previewOn(p))).toEqual([true, true, true, true, false, false, false, false, false]);
  });
  it("« Mon compte » : son propre mois de juin, modifiable ; fusion annulée ou faite : plus d'aperçu", async () => {
    const c = await client(); c.setViewMonth("2027-06"); c.chooseLens("own"); expect(c.previewOn("/input")).toBe(false); c.chooseLens(null); expect(c.previewOn("/input")).toBe(true);
    c.applyCouple({ ...scheduled, household: null }); expect(c.previewOn("/input")).toBe(false);
    c.applyCouple({ me: "camille", members: [C, S], spaceId: "e", from: "2027-06" }); expect([c.previewOn("/input"), c.lensOf("/plan")]).toEqual([false, null]);
  });
  it("proposée mais pas confirmée : rien", async () => { const c = await client(); c.applyCouple({ ...scheduled, household: { ...scheduled.household, confirmed: false } }); c.setViewMonth("2027-06"); c.chooseLens("both"); expect(["/input", "/patrimoine"].map((p) => c.previewOn(p))).toEqual([false, false]); });
  it("les caches ne confondent jamais son compte et l'aperçu", async () => { const c = await client(); c.setViewMonth("2027-06"); expect(c.viewIndex(c.lensOf("/plan"))).not.toBe(c.viewIndex(c.lensOf("/dashboard"))); });
});

describe("requêtes", () => {
  const seen: { url: string; preview: string | null }[] = [];
  beforeEach(() => { seen.length = 0; vi.unstubAllGlobals(); });
  it("depuis un mois en aperçu, précharger une page de son compte demande bien son compte", async () => {
    vi.resetModules(); const native = vi.fn(async (u: string, init?: RequestInit) => { seen.push({ url: u, preview: new Headers(init?.headers).get("x-preview") }); return new Response(u.endsWith("apercu") ? '{"version":"v1"}' : "[]", { status: 200 }); });
    const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
    const win = { fetch: native, dispatchEvent: () => true, location: { pathname: "/plan" } }; vi.stubGlobal("window", win); vi.stubGlobal("localStorage", store()); vi.stubGlobal("sessionStorage", store());
    const c = await import("@/lib/couple/client"); const api = await import("@/lib/api"); vi.stubGlobal("fetch", win.fetch); c.applyCouple(scheduled); c.setViewPath("/plan"); c.setViewMonth("2027-06");
    await api.getJson("/api/entries"); await api.getJson("/api/entries", undefined, "/dashboard"); await fetch("/api/categories");
    // L'aperçu est préparé avant la première lecture, une seule fois
    expect(seen[0].url).toBe("/api/couple/apercu"); expect(seen.filter((x) => x.url.endsWith("apercu")).length).toBe(1);
    expect(seen.slice(1)).toEqual([{ url: "/api/entries", preview: "1" }, { url: "/api/entries", preview: "" }, { url: "/api/categories", preview: "1" }]);
  });
});

describe("mois lointain", () => {
  const today = { year: 2026, month: 12 }; const rows = [9, 10, 11].flatMap((m) => [{ year: 2026, month: m, group: "revenus", category: "Salaire", amount: 2500 }, { year: 2026, month: m, group: "fixes", category: "Loyer", amount: 350 }]);
  it("les montants habituels viennent des derniers mois connus, en juin comme en janvier", () => { const at = (year: number, month: number) => usualLines(rows, { year, month }, today); expect(at(2027, 6)).toEqual(at(2027, 1)); expect(at(2028, 3)).toEqual(at(2027, 1)); expect(at(2027, 1).length).toBe(2); });
  it("loyer planifié par l'un, saisi par l'autre : les deux dans six mois aussi, et les douze mois du plan", () => {
    const a = empty(), b = empty(); a.categories = [cat("a", "fixes", "Loyer")]; b.categories = [cat("b", "fixes", "Loyer")]; b.entries = [9, 10, 11].map((m) => entry(`e${m}`, 2026, m, "fixes", "Loyer", 350));
    a.fixedCosts = [{ id: "f", name: "Loyer", category: "Loyer", amount: 900, dayOfMonth: 5, frequency: "monthly", startYear: 2026, startMonth: 1, endDate: null, confirmed: true, archived: false }];
    const S0 = mergeDatasets(a, b, NONE, [C, S], ids(), null); expect(missingCharges(S0, [C, S], "2027-06", new Set(), "2026-12").map((c) => [c.amount, c.startYear, c.startMonth, c.pastOwnerId])).toEqual([[350, 2026, 12, "sacha"]]);
  });
});
