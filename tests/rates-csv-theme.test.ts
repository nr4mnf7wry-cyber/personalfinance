import { describe, it, expect } from "vitest";
import { toCsv } from "@/lib/csv";
import { rateOf, resolveRate, toRates, currenciesOf } from "@/lib/fx/rates";
import { axisEuro } from "@/lib/theme";

describe("taux de change — jamais de 1 silencieux", () => {
  it("EUR vaut 1, devise inconnue vaut 0 (exclue)", () => {
    expect(rateOf({}, "EUR")).toBe(1);
    expect(rateOf({}, null)).toBe(1);
    expect(rateOf({}, "USD")).toBe(0);
    expect(rateOf({ USD: 0.92 }, "usd")).toBe(0.92);
    expect(rateOf({ USD: NaN }, "USD")).toBe(0);
  });
  it("priorité : direct > dernier connu > manquant", () => {
    expect(resolveRate("USD", { rate: 0.9, date: "2026-12-18" }, { rate: 0.8 }).status).toBe("live");
    const c = resolveRate("USD", null, { rate: 0.8, date: "2026-12-01" });
    expect(c).toEqual({ currency: "USD", rate: 0.8, status: "cached", date: "2026-12-01" });
    expect(resolveRate("USD", null, null)).toEqual({ currency: "USD", rate: 0, status: "missing", date: null });
  });
  it("les taux manquants ne sont pas exposés comme utilisables", () => {
    const r = toRates([resolveRate("USD", { rate: 0.9 }, null), resolveRate("GBP", null, null)]);
    expect(r).toEqual({ EUR: 1, USD: 0.9 });
  });
  it("collecte les devises de plusieurs listes", () => {
    expect(currenciesOf([{ currency: "usd" }, { currency: "EUR" }], [{ currency: "GBP" }, { currency: null }])).toEqual(["GBP", "USD"]);
  });
});

describe("export CSV", () => {
  it("échappe séparateurs, guillemets et formules", () => {
    expect(toCsv([["a;b", '"q"', "=1+1", -5]])).toBe('\ufeff"a;b";"""q""";\'=1+1;-5');
  });
});

describe("format des axes", () => {
  it("compacte en k€ / M€", () => {
    expect(axisEuro(36000)).toBe("36\u202fk€");
    expect(axisEuro(1500)).toBe("1,5\u202fk€");
    expect(axisEuro(2_500_000)).toBe("2,5\u202fM€");
    expect(axisEuro(-12000)).toBe("-12\u202fk€");
    expect(axisEuro(420)).toBe("420\u202f€");
  });
});
