import { describe, it, expect } from "vitest";
import { runMonteCarlo, mulberry32, pensionAdvanceTax, McInput, DEFAULT_ASSUMPTIONS } from "@/lib/finance/montecarlo";

const base: McInput = {
  startValue: 10000, monthlySavings: 500, savingsGrowthPct: 0, years: 20,
  allocation: { equity: 60, bond: 30, cash: 10, real_estate: 0 }, assumptions: DEFAULT_ASSUMPTIONS,
  inflationPct: 2, annualCostPct: 0, events: [], goals: [{ name: "Objectif", target: 150000, yearOffset: 20 }], runs: 2000, seed: 42,
};
const zeroVol = { equity: { expectedReturnPct: 6, volatilityPct: 0 }, bond: { expectedReturnPct: 2.5, volatilityPct: 0 }, cash: { expectedReturnPct: 1.5, volatilityPct: 0 }, real_estate: { expectedReturnPct: 4, volatilityPct: 0 } };

describe("Monte Carlo — contrôles statistiques", () => {
  it("volatilité nulle = calcul déterministe (P10 = P50 = P90)", () => {
    const o = runMonteCarlo({ ...base, assumptions: zeroVol, runs: 200 });
    const y = 20;
    expect(o.nominal.p10[y]).toBeCloseTo(o.deterministic.nominal[y], 4);
    expect(o.nominal.p90[y]).toBeCloseTo(o.deterministic.nominal[y], 4);
    // calcul indépendant : rendement mensuel constant + versements
    const r = 0.6 * 1.06 ** (1 / 12) + 0.3 * 1.025 ** (1 / 12) + 0.1 * 1.015 ** (1 / 12); // rééquilibrage mensuel
    let v = 10000; for (let m = 0; m < 240; m++) v = v * r + 500;
    expect(o.deterministic.nominal[y]).toBeCloseTo(v, 4);
  });
  it("graine fixe = résultat identique ; autre graine = résultat différent", () => {
    const a = runMonteCarlo(base), b = runMonteCarlo(base), c = runMonteCarlo({ ...base, seed: 7 });
    expect(a.nominal.p50).toEqual(b.nominal.p50);
    expect(a.nominal.p50[20]).not.toBe(c.nominal.p50[20]);
  });
  it("percentiles ordonnés et dispersion qui s'élargit avec le temps", () => {
    const o = runMonteCarlo(base);
    for (let y = 1; y <= 20; y++) { expect(o.nominal.p10[y]).toBeLessThanOrEqual(o.nominal.p50[y]); expect(o.nominal.p50[y]).toBeLessThanOrEqual(o.nominal.p90[y]); }
    expect(o.nominal.p90[20] - o.nominal.p10[20]).toBeGreaterThan(o.nominal.p90[5] - o.nominal.p10[5]);
  });
  it("moyenne simulée proche de l'espérance (loi des grands nombres)", () => {
    const o = runMonteCarlo({ ...base, monthlySavings: 0, years: 10, runs: 20000, allocation: { equity: 100, bond: 0, cash: 0, real_estate: 0 } });
    // une seule classe : l'espérance théorique vaut 10000 × 1,06^10 ; la médiane log-normale est plus basse
    expect(o.deterministic.nominal[10]).toBeCloseTo(10000 * Math.pow(1.06, 10), 0);
    expect(o.nominal.p50[10]).toBeLessThan(o.deterministic.nominal[10]);
    expect(o.nominal.p50[10]).toBeGreaterThan(10000 * Math.pow(1.06, 10) * 0.85);
  });
  it("valeurs réelles = nominales déflatées", () => {
    const o = runMonteCarlo(base);
    expect(o.real.p50[10]).toBeCloseTo(o.nominal.p50[10] / Math.pow(1.02, 10), 6);
  });
  it("prélèvements (épargne négative) : jamais de valeur négative, épuisement compté", () => {
    const o = runMonteCarlo({ ...base, startValue: 20000, monthlySavings: -300, years: 30, runs: 1000 });
    expect(Math.min(...o.nominal.p10)).toBeGreaterThanOrEqual(0);
    expect(o.depletionProbability).toBeGreaterThan(0.5);
  });
  it("horizon très long (70 ans) : résultats finis", () => {
    const o = runMonteCarlo({ ...base, years: 70, runs: 300 });
    expect(Number.isFinite(o.nominal.p90[70])).toBe(true);
  });
  it("événement ponctuel et taxe anticipative appliqués", () => {
    const d = (x: Partial<McInput>) => runMonteCarlo({ ...base, assumptions: zeroVol, runs: 100, ...x }).deterministic.nominal[20];
    expect(d({ events: [{ yearOffset: 10, amount: -20000, label: "Achat" }] })).toBeLessThan(d({}));
    expect(d({ pensionTax: { yearOffset: 5, amount: 1000 } })).toBeLessThan(d({}));
  });
  it("probabilité d'atteindre un objectif cohérente", () => {
    const o = runMonteCarlo({ ...base, goals: [{ name: "facile", target: 1, yearOffset: 20 }, { name: "impossible", target: 1e9, yearOffset: 20 }] });
    expect(o.goals[0].probability).toBe(1); expect(o.goals[1].probability).toBe(0);
  });
  it("allocation invalide refusée", () => {
    expect(() => runMonteCarlo({ ...base, allocation: { equity: 50, bond: 0, cash: 0, real_estate: 0 } })).toThrow();
  });
  it("générateur uniforme : moyenne ≈ 0,5", () => {
    const g = mulberry32(1); let s = 0; for (let i = 0; i < 100000; i++) s += g();
    expect(s / 100000).toBeCloseTo(0.5, 2);
  });
});

describe("Taxe anticipative (paramètres 2026 : 8 %, rendement fictif 4,75 %)", () => {
  it("base = versements capitalisés jusqu'à l'échéance", () => {
    const r = pensionAdvanceTax([{ year: 2030, amount: 1000 }, { year: 2031, amount: 1000 }], 2032, 8, 4.75);
    expect(r.base).toBeCloseTo(1000 * 1.0475 ** 2 + 1000 * 1.0475, 6);
    expect(r.tax).toBeCloseTo(r.base * 0.08, 6);
  });
});
