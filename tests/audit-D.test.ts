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
