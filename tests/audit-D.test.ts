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
