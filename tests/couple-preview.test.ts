// Fusion prévue plus tard : les mois à deux se voient déjà, en lecture, sans jamais mélanger l'aperçu et son propre compte.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usualLines } from "@/lib/calendar/usual";
import { mergeDatasets, missingCharges, splitDataset } from "@/lib/couple/dataset";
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
  it("adresse ouverte directement sur un mois à deux : l'aperçu dès le premier affichage, sans passer par son propre compte", async () => {
    vi.resetModules(); const none = { getItem: () => null, setItem: () => {}, removeItem: () => {} }; vi.stubGlobal("localStorage", none); vi.stubGlobal("sessionStorage", none);
    vi.stubGlobal("window", { location: { pathname: "/plan", search: "?periode=2027-06" } }); const c = await import("@/lib/couple/client"); c.applyCouple(scheduled); expect(c.previewOn("/plan")).toBe(true); vi.unstubAllGlobals();
  });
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
    expect(seen.slice(1)).toEqual([{ url: "/api/entries", preview: "v1" }, { url: "/api/entries", preview: "" }, { url: "/api/categories", preview: "v1" }]);
  });

  /** Page en aperçu, avec un aperçu déjà prêt ou non ; `answer` : réponse du serveur. */
  const page = async (preview: string | null, answer: (u: string) => Response | Promise<Response>) => {
    vi.resetModules(); const native = vi.fn(async (u: string, init?: RequestInit) => { seen.push({ url: u, preview: new Headers(init?.headers).get("x-preview") }); return answer(u); });
    const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
    const events: string[] = []; const win = { fetch: native, dispatchEvent: (e: Event) => { events.push(e.type); return true; }, location: { pathname: "/plan" } }; vi.stubGlobal("window", win); vi.stubGlobal("localStorage", store()); vi.stubGlobal("sessionStorage", store());
    const c = await import("@/lib/couple/client"), api = await import("@/lib/api"), p = await import("@/lib/couple/preview"); vi.stubGlobal("fetch", win.fetch);
    c.applyCouple({ ...scheduled, household: { ...scheduled.household, preview } }); c.setViewPath("/plan"); c.setViewMonth("2027-06"); return { c, api, p, events };
  };
  it("un aperçu déjà prêt s'affiche sans attendre la vérification, même si elle ne répond jamais", async () => {
    const { api, p } = await page("v1", (u) => (u.endsWith("apercu") ? new Promise<Response>(() => {}) : new Response("[1]", { status: 200 })));
    void p.refreshPreview(); expect(await api.getJson("/api/entries")).toEqual([1]); expect(seen.at(-1)).toEqual({ url: "/api/entries", preview: "v1" });
  });
  it("vérification en échec : l'aperçu affiché reste, l'échec est dit et se réessaie", async () => {
    let ok = false; const { c, p } = await page("v1", () => (ok ? new Response('{"version":"v2"}', { status: 200 }) : new Response('{"error":"Lecture impossible","code":"P2024"}', { status: 500 })));
    await expect(p.refreshPreview()).rejects.toThrow("Lecture impossible"); expect(c.previewVersion()).toBe("v1"); ok = true; await p.refreshPreview(); expect(c.previewVersion()).toBe("v2");
  });
  it("aperçu refait entre-temps : la page prend le nouveau en entier et relit tout", async () => {
    let n = 0; const { c, api } = await page("v1", () => new Response(JSON.stringify([++n]), { status: 200, headers: n > 1 ? { "x-space-changed": "apercu:v2" } : {} }));
    expect([await api.getJson("/api/entries"), await api.getJson("/api/entries")]).toEqual([[1], [1]]); await api.getJson("/api/debts"); expect(c.previewVersion()).toBe("v2");
    expect(await api.getJson("/api/entries")).toEqual([3]); expect(seen.at(-1)!.preview).toBe("v2");
  });
  it("vérifié une fois par minute, pas à chaque page ; refait après une saisie ; fusion annulée : le compte est relu", async () => {
    let status = 200; const { api, p, events } = await page("v1", (u) => new Response(u.endsWith("apercu") ? '{"version":"v1"}' : "{}", { status: u.endsWith("apercu") ? status : 200 })); const checks = () => seen.filter((x) => x.url.endsWith("apercu")).length;
    await p.refreshPreview(); await p.refreshPreview(); expect(checks()).toBe(1); await api.sendJson("/api/days", "POST", {}); await p.refreshPreview(); expect(checks()).toBe(2);
    await api.sendJson("/api/days", "POST", {}); status = 409; await p.refreshPreview().catch(() => {}); expect(events).toContain("space-changed");
  });
  it("mois du calendrier et préférences : rangés par compte affiché, jamais ceux de l'autre le temps d'une lecture", async () => {
    const { c } = await page("v1", (u) => new Response(JSON.stringify({ days: [], lines: [], of: u }), { status: 200 })); const { fetchMonth, put } = await import("@/lib/hooks/useCalendarMonth");
    const both = await fetchMonth(2027, 6); expect(c.accountKey()).toBe("apercu"); c.chooseLens("own"); expect(c.accountKey()).toBe(""); let touched = false; put(2027, 6, (d) => { touched = true; return d; }); expect(touched).toBe(false);
    const n = seen.length; const own = await fetchMonth(2027, 6); expect(own).not.toBe(both); expect(seen[n]).toEqual({ url: "/api/days?annee=2027&mois=6", preview: null });
  });
});

describe("cours de l'aperçu : lus dans les deux comptes, sans copie", () => {
  it("chaque titre écrit garde ses titres d'origine ; un titre détenu par les deux en a deux, le premier compte d'abord", () => {
    const a = empty(), b = empty(); const t = (id: string, isin: string | null, ticker: string | null) => ({ id, isin, ticker, name: id, type: "etf" });
    a.instruments = [t("a1", "IE1", null), t("a2", null, "NVDA")]; b.instruments = [t("b1", "IE1", "CSPX"), t("b2", null, "ACME")];
    const M = mergeDatasets(a, b, NONE, [C, S], ids()); expect(M.instruments.map((x) => M.titles![x.id])).toEqual([["a1", "b1"], ["a2"], ["b2"]]);
    const own = splitDataset(M, C, ids()); expect(Object.values(own.titles!)).toEqual(M.instruments.map((x) => [x.id])); expect(Object.keys(own.titles!)).toEqual(own.instruments.map((x) => x.id));
  });
  it("même jour et même source des deux côtés : le cours du premier compte ; sinon tous, par date", async () => {
    vi.resetModules(); const row = (instrumentId: string, date: string, price: number, source = "market") => ({ instrumentId, date: new Date(`${date}T00:00:00Z`), price, currency: "EUR", source }); let where: unknown = null;
    vi.doMock("@/lib/prisma", () => ({ prisma: { priceHistory: { findMany: async (q: { where: unknown }) => { where = q.where; return [row("b1", "2026-01-01", 9), row("a1", "2026-02-01", 10), row("b1", "2026-02-01", 11), row("b1", "2026-02-01", 12, "manual"), row("a2", "2026-02-01", 5)]; } } } }));
    const { readHistories } = await import("@/app/api/prices/histories"); const h = await readHistories({ userId: "copie", preview: { titles: { n1: ["a1", "b1"], n2: ["a2"] } } }); vi.doUnmock("@/lib/prisma");
    expect(where).toEqual({ instrumentId: { in: ["a1", "b1", "a2"] } }); expect(h.n1.map((p) => [p.date, p.price, p.source])).toEqual([["2026-01-01", 9, "market"], ["2026-02-01", 10, "market"], ["2026-02-01", 12, "manual"]]); expect(h.n2.map((p) => p.price)).toEqual([5]);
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
