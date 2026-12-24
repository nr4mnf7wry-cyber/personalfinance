// Régressions de l'audit (lot D) : cours en pence, VNI sans devise, rafraîchissement des prix,
// répartition des objectifs, dates « du jour », performance, cache, devises affichées.
import { afterEach, describe, expect, test, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

const jsonRes = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, url: "", json: async () => body });

describe("H4 M13 : unités et devises des fournisseurs de prix", () => {
  const yahoo = (currency: string, close: number, live: number) => ({ chart: { result: [{
    timestamp: [Date.UTC(2026, 11, 22) / 1000], indicators: { quote: [{ close: [close] }] },
    meta: { currency, regularMarketPrice: live, regularMarketTime: Date.UTC(2026, 11, 23, 16) / 1000 } }] } });

  test.each([["GBp", "GBP"], ["ZAc", "ZAR"], ["ILA", "ILS"]])("H4 cours Yahoo en %s converti en %s / 100", async (sub, main) => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonRes(yahoo(sub, 250, 260))));
    const { fetchPrices } = await import("@/lib/server/priceProviders");
    const r = await fetchPrices({ ticker: "VOD.L", isin: null, currency: main, priceSource: "market" }, {});
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.points).toEqual([
      { date: "2026-12-22", price: 2.5, currency: main },
      { date: "2026-12-23", price: 2.6, currency: main },
    ]);
  });

  test("H4 une devise ordinaire reste inchangée (GBP, usd)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonRes(yahoo("usd", 100, 101))));
    const { fetchPrices } = await import("@/lib/server/priceProviders");
    const r = await fetchPrices({ ticker: "AAPL", isin: null, currency: "USD", priceSource: "market" }, {});
    expect(r.ok && r.points.map((p) => [p.price, p.currency])).toEqual([[100, "USD"], [101, "USD"]]);
  });

  test("M13 VNI sans devise : échec explicite, jamais EUR par défaut", async () => {
    vi.stubEnv("EODHD_API_KEY", "k"); vi.stubEnv("EODHD_ALLOWED_EMAILS", "a@b.c");
    vi.stubGlobal("fetch", vi.fn(async () => jsonRes([{ isPrimary: true, previousClose: 12.3, previousCloseDate: "2026-12-23" }])));
    const { fetchPrices } = await import("@/lib/server/priceProviders");
    const r = await fetchPrices({ ticker: null, isin: "LU0000000000", currency: "USD", priceSource: "eodhd" }, { email: "a@b.c" });
    expect(r).toEqual({ ok: false, reason: "Devise de la VNI inconnue." });
  });
});

describe("M12 : un échec du rafraîchissement ne fait pas perdre l'historique enregistré", () => {
  test("M12 route : un instrument en erreur n'empêche pas de renvoyer tous les historiques", async () => {
    vi.resetModules();
    const stored = [{ instrumentId: "a", date: new Date("2026-12-20T00:00:00Z"), price: 10, currency: "EUR", source: "market" },
      { instrumentId: "b", date: new Date("2026-12-20T00:00:00Z"), price: 20, currency: "EUR", source: "market" }];
    vi.doMock("@/lib/server/api", () => ({ requireUser: async () => ({ userId: "u", email: null }) }));
    vi.doMock("@/lib/server/priceProviders", () => ({ fetchPrices: async () => ({ ok: true, points: [{ date: "2026-12-23", price: 11, currency: "EUR" }] }) }));
    vi.doMock("@/lib/prisma", () => ({ prisma: {
      instrument: { findMany: async () => ["a", "b"].map((id) => ({ id, priceSource: "market", ticker: id, transactions: [], prices: [] })) },
      priceHistory: {
        findFirst: async () => null,
        upsert: async (q: any) => { if (q.where.instrumentId_date_source.instrumentId === "b") throw new Error("P2002"); return {}; },
        findMany: async () => stored,
      },
    } }));
    try {
      const { POST } = await import("@/app/api/prices/refresh/route");
      const res = await POST();
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(Object.keys(body.histories).sort()).toEqual(["a", "b"]);
      expect(body.errors.b).toMatch(/erreur technique/);
      expect(body.errors.a).toBeUndefined();
    } finally { vi.doUnmock("@/lib/server/api"); vi.doUnmock("@/lib/server/priceProviders"); vi.doUnmock("@/lib/prisma"); vi.resetModules(); }
  });

  test("M12 client : rafraîchissement en échec → historiques enregistrés gardés + erreur globale", async () => {
    vi.resetModules();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: any) => {
      if (url === "/api/prices/refresh" && init?.method === "POST") return jsonRes({ error: "timeout" }, false);
      if (url === "/api/prices") return jsonRes({ histories: { a: [{ date: "2026-12-20", price: 10, currency: "EUR", source: "market" }] } });
      return jsonRes([]);
    }));
    const m: any = await import("@/lib/hooks/useInvestmentData");
    // ce que donne le POST en échec (refreshedAt null), puis le repli sur l'historique enregistré
    const p = await m.withStoredPrices({ histories: {}, priceErrors: {}, refreshedAt: null });
    expect(p.histories.a).toHaveLength(1);
    expect(p.priceErrors._global).toMatch(/Mise à jour des cours impossible/);
    const ok = { histories: { b: [] }, priceErrors: {}, refreshedAt: "2026-12-24T10:00:00Z" };
    expect(await m.withStoredPrices(ok)).toBe(ok);
  });
});

describe("H10 M4 M16 : répartition et cible des objectifs", () => {
  const baseGoal = (o: Record<string, unknown>) => ({ id: "g", name: "G", type: "project", targetMode: "fixed", targetAmount: 1000, targetDate: null, reserveMonths: null, period: null,
    priority: 1, fundingSource: null, currentMode: "auto", currentAmount: null, monthlyPlanned: null, expectedReturnPct: null, status: "funding", linkedCategory: null, debtId: null,
    archived: false, closingSummary: null, closedAt: null, createdAt: "2026-01-01", lines: [], contributions: [], sources: [{ kind: "savings" }], ...o });
  const src = { liquid: 20000, investments: null, pension: null, avgFixed: 1000, debts: [] };

  test("H10 cible calculée (réserve 3 mois) : la cible résolue est passée à la cascade, pas null", async () => {
    const cur: any = await import("@/lib/goals/current");
    const { allocateGoals } = await import("@/lib/goals/sources");
    const reserve = cur.allocGoalOf(baseGoal({ id: "R", type: "reserve", targetMode: "calculated", reserveMonths: 3, priority: 1 }), src);
    const project = cur.allocGoalOf(baseGoal({ id: "P", priority: 2, targetAmount: 5000 }), src);
    expect(reserve.target).toBe(3000);
    const values = new Map([["savings:", { key: "savings:", label: "Épargne totale", value: 10000, asOf: "2026-11-30" }]]);
    const out = allocateGoals([reserve, project], values, "priority");
    expect([out.get("R")!.current, out.get("P")!.current]).toEqual([3000, 5000]);
  });

  test("M4 cascade : les versements après la date de la source réduisent le besoin (A 10000, B 7000)", async () => {
    const { allocateGoals } = await import("@/lib/goals/sources");
    const values = new Map([["savings:", { key: "savings:", label: "Épargne totale", value: 15000, asOf: "2026-10-31" }]]);
    const g = (id: string, priority: number, contributions: any[]) => ({ id, name: id, priority, target: 10000, sources: [{ kind: "savings" as const }], contributions });
    const out = allocateGoals([g("A", 1, [{ year: 2026, month: 12, amount: 2000, source: "plan" }]), g("B", 2, [])], values, "priority");
    expect([out.get("A")!.current, out.get("B")!.current]).toEqual([10000, 7000]);
    expect(out.get("A")!.contributionsAfter).toBe(2000);
  });

  test("M16 cible effacée en mode fixe : refusée (400) au lieu d'être enregistrée à 0", async () => {
    const sch: any = await import("@/lib/goals/schema");
    expect(sch.goalCreateSchema.safeParse({ name: "Voyage", targetMode: "fixed", targetAmount: null }).success).toBe(false);
    expect(sch.goalCreateSchema.safeParse({ name: "Voyage", targetAmount: null }).success).toBe(false);
    expect(sch.goalCreateSchema.safeParse({ name: "Réserve", type: "reserve", targetMode: "calculated", targetAmount: null }).success).toBe(true);
    expect(sch.targetAmountError({ targetAmount: null }, "fixed")).toMatch(/Montant cible requis/);
    expect(sch.targetAmountError({ targetAmount: null }, "calculated")).toBeNull();
    expect(sch.targetAmountError({ targetAmount: null, targetMode: "calculated" }, "fixed")).toBeNull();
    expect(sch.goalData({ targetAmount: null })).not.toHaveProperty("targetAmount");
  });
});

describe("M10 M11 L9 : jour calendaire (Bruxelles) au lieu de l'heure", () => {
  test("L9 localToday : date du jour à Bruxelles, pas en UTC", async () => {
    const { localToday } = await import("@/lib/dates");
    expect(localToday(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01"); // 00:30 à Bruxelles
    expect(localToday(new Date("2026-07-01T22:30:00Z"))).toBe("2026-07-02"); // 00:30 heure d'été
    expect(localToday(new Date("2026-12-24T12:00:00Z"))).toBe("2026-12-24");
  });

  // achat du jour saisi le matin : stocké à midi local (11:00 UTC), il est 09:00 à Bruxelles
  const morning = () => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-24T08:00:00Z")); };
  const buy = { date: "2026-12-24T11:00:00.000Z", type: "achat", amount: 2000, currency: "EUR", ticker: "IWDA", instrumentId: "iw", quantity: 20 };

  test("M10 achat daté d'aujourd'hui compté dès le matin (épargne investie et positions)", async () => {
    morning();
    const { computeMonthTotals } = await import("@/lib/finance/aggregate");
    const { holdings } = await import("@/lib/finance/metrics");
    const t = computeMonthTotals([{ year: 2026, month: 12, group: "revenus" as any, category: "S", amount: 1 }], [], [buy] as any);
    expect(t.find((x) => x.month === 12)!.netInvested).toBe(2000);
    expect(holdings([buy] as any).map((p) => p.quantity)).toEqual([20]);
  });

  test("M10 lot employeur daté d'aujourd'hui : valeur à l'acquisition exigée dès le matin", async () => {
    morning();
    const { lotProblem } = await import("@/lib/schemas/lotSchema");
    expect(lotProblem({ type: "achat", acquisitionType: "rsu_vest", fmvAtAcquisition: null, date: buy.date })).toMatch(/valeur de marché/);
    expect(lotProblem({ type: "achat", acquisitionType: "rsu_vest", fmvAtAcquisition: null, date: "2026-12-25T11:00:00.000Z" })).toBeNull();
  });

  test("M11 apports nets en fin de mois : achat du dernier jour inclus, ventes nettes de frais", async () => {
    const { netContributionsUntil } = await import("@/lib/finance/lots") as any;
    const tx = [
      { date: "2026-11-30T11:00:00.000Z", type: "achat", amount: 1000, fees: 5, currency: "EUR", ticker: "A", quantity: 10 },
      { date: "2026-11-15T11:00:00.000Z", type: "vente", amount: 500, fees: 10, tob: 3.5, currency: "EUR", ticker: "B", quantity: 5 },
      { date: "2026-12-01T11:00:00.000Z", type: "achat", amount: 700, currency: "EUR", ticker: "A", quantity: 7 },
    ];
    expect(netContributionsUntil(tx, () => 1, new Date(2026, 10, 30))).toBeCloseTo(1005 - 486.5, 6);
  });
});

describe("L11 L5 L4 : performance et variations", () => {
  test("L5 XIRR : flux tous le même jour → null (pas +4 950 %)", async () => {
    const { xirr } = await import("@/lib/finance/performance");
    expect(xirr([{ date: "2026-12-24", amount: -1000 }, { date: "2026-12-24", amount: 1000 }])).toBeNull();
    expect(xirr([{ date: "2026-12-24", amount: -1000 }, { date: "2026-12-24", amount: 1010 }])).toBeNull();
    const r = xirr([{ date: "2026-12-17", amount: -1000 }, { date: "2026-12-24", amount: 1010 }]);
    expect(r!).toBeCloseTo(Math.pow(1.01, 365 / 7) - 1, 6); // +1 % en 7 jours, annualisé
    expect(xirr([{ date: "2025-01-01", amount: -1000 }, { date: "2026-01-01", amount: 1050 }])!).toBeCloseTo(0.05, 6);
  });

  test("L5 « Mois en cours » consulté le 1er, cours inchangés : XIRR null", async () => {
    const { computePerformance } = await import("@/lib/finance/portfolioPerformance");
    const inst = [{ id: "f", type: "fund", currency: "EUR", priceFrequency: "manual", name: "Fonds" }];
    const tx = [{ date: "2026-06-01", ticker: "F", instrumentId: "f", type: "achat", quantity: 10, amount: 1000, currency: "EUR" }];
    const hist = { f: [{ date: "2026-10-31", price: 120, currency: "EUR", source: "manual" }] };
    const p = computePerformance({ transactions: tx as any, dividends: [], instruments: inst as any, histories: hist as any, rates: { EUR: 1 } as any, start: new Date(2026, 11, 1), end: new Date(2026, 11, 1, 10) });
    expect([p.xirrAnnual, p.xirrCumulative, p.periodResult]).toEqual([null, null, 0]);
  });

  test("L11 « 1 an » sur une fenêtre bissextile (366 j) : pas d'annualisation", async () => {
    const { annualize } = await import("@/lib/finance/performance");
    expect(annualize(0.1, 365)).toBeNull();
    expect(annualize(0.1, 366)).toBeNull();
    expect(annualize(0.1, 730)).toBeCloseTo(Math.pow(1.1, 365 / 730) - 1, 9);
  });

  test("L11 periodStart('1y') le 29 février → 28 février de l'année précédente", async () => {
    const { periodStart } = await import("@/lib/finance/performance");
    const ymd = (d: Date | null) => d && `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    expect(ymd(periodStart("1y", new Date(2028, 1, 29), null))).toBe("2027-2-28");
    expect(ymd(periodStart("3y", new Date(2028, 1, 29), null))).toBe("2025-2-28");
    expect(ymd(periodStart("1y", new Date(2026, 11, 24), null))).toBe("2025-12-24");
  });

  test("L4 variation sur un an d'une catégorie nouvelle : null (« nouveau »), pas +100 %", async () => {
    const { yoyByCategory } = await import("@/lib/finance/aggregate");
    const e = (year: number, category: string, amount: number) => ({ year, month: 12, group: "variables" as any, category, amount });
    const r = yoyByCategory([e(2026, "Sport", 50), e(2026, "Courses", 300), e(2025, "Courses", 200)], 2026, 12);
    expect(r.find((x) => x.category === "Sport")!.deltaPct).toBeNull();
    expect(r.find((x) => x.category === "Courses")!.deltaPct).toBe(50);
  });
});

describe("M2 : cache des lectures et écritures concurrentes", () => {
  test("M2 une lecture partie avant une écriture n'est ni mise en cache comme fraîche ni servie après", async () => {
    vi.resetModules();
    let serverDays: any[] = []; let hold = true;
    const resolvers: (() => void)[] = [];
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("fetch", (_url: string, init?: any) => {
      if ((init?.method ?? "GET") === "GET") {
        const snapshot = JSON.stringify({ days: serverDays, lines: [], fixedCosts: [], flow: null, balance: null });
        const res = { ok: true, status: 200, json: async () => JSON.parse(snapshot) };
        return hold ? new Promise((r) => resolvers.push(() => r(res))) : Promise.resolve(res);
      }
      serverDays = [...serverDays, { id: `e${serverDays.length + 1}`, date: "2026-12-10", group: "variables", category: "Courses", amount: 50 }];
      return Promise.resolve({ ok: true, status: 200, json: async () => serverDays.at(-1) });
    });
    delete (globalThis as any).__ftWriteHook;
    try {
      const api = await import("@/lib/api");
      const cm = await import("@/lib/hooks/useCalendarMonth");
      const pending = cm.fetchMonth(2026, 12);                 // lecture en cours (montage, préchargement)
      await api.sendJson("/api/days", "POST", { amount: 50 }); // écriture pendant la lecture
      // lecture forcée après l'écriture : ne doit pas réutiliser la lecture d'avant
      const forced = cm.fetchMonth(2026, 12, true);
      resolvers.splice(0).forEach((r) => r());
      await pending;
      hold = false; resolvers.splice(0).forEach((r) => r());
      expect((await forced).days).toHaveLength(1);
      const again = await cm.fetchMonth(2026, 12);
      expect(again.days).toHaveLength(1);

      // getJson : une lecture demandée après une écriture ne reçoit pas la réponse d'avant l'écriture
      hold = true;
      const p1 = api.getJson("/api/entries-x");
      await api.sendJson("/api/entries-x", "POST", {});
      const p2 = api.getJson("/api/entries-x");
      hold = false; resolvers.splice(0).forEach((r) => r());
      const [a, b] = await Promise.all([p1, p2]);
      expect(a).not.toBe(b);
      expect((b as any).days).toHaveLength(2);
    } finally { delete (globalThis as any).__ftWriteHook; vi.resetModules(); }
  });
});

describe("M14 M18 : devises signalées et affichées", () => {
  test("M14 bandeau des taux sur les pages qui utilisent rateOf (Saisie, profil fiscal, plan)", async () => {
    const { needsFxNotice } = await import("@/components/layout/RatesNotice") as any;
    for (const p of ["/input", "/parametres/profil-fiscal", "/plan", "/plan/analyse", "/plan/objectifs", "/plan/projection", "/dashboard", "/patrimoine", "/patrimoine/investissements", "/patrimoine/fiscalite"])
      expect([p, needsFxNotice(p)]).toEqual([p, true]);
    for (const p of ["/patrimoine/dettes", "/input/historique", "/parametres/categories", "/aide"]) expect([p, needsFxNotice(p)]).toEqual([p, false]);
  });

  test("M18 Amount : montant affiché dans sa devise (USD, GBP), EUR par défaut inchangé", async () => {
    vi.stubGlobal("React", await import("react"));
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const Amount = (await import("@/components/ui/Amount")).default as any;
    const html = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(Amount, props));
    expect(html({ value: 50000, currency: "USD" })).toContain("$US");
    expect(html({ value: 50000, currency: "USD" })).not.toContain("€");
    expect(html({ value: 1200, currency: "GBP", subtle: false })).toContain("£");
    expect(html({ value: -50000 })).toBe('<span class="money tabular-nums ">−50\u202f000,00<span class="amt-sym">€</span></span>');
  });
});
