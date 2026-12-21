// Mesure de durée des moteurs (D1). Exécution : npx vitest run tests/bench
import { test } from "vitest";
import { runMonteCarlo } from "@/lib/finance/montecarlo";
import { computeTax, emptyAppData } from "@/lib/tax/engine";
import { findOpportunities } from "@/lib/tax/opportunities";
import { emptyProfile } from "@/lib/tax/profile";
import { loadTaxParams } from "../helpers/taxParams";

function time(label: string, n: number, fn: () => unknown) {
  fn(); const t0 = performance.now(); for (let i = 0; i < n; i++) fn();
  const ms = (performance.now() - t0) / n; // eslint-disable-next-line no-console
  console.log(`BENCH ${label}: ${ms.toFixed(2)} ms`); return ms;
}
test("durées moteurs", () => {
  const params = loadTaxParams(); const app = emptyAppData(); const p = emptyProfile();
  p.region = "VL"; p.municipality = "Gand"; p.municipalRate = 7; p.marital = "single"; p.propertiesConfirmed = true; p.persons[0].birthYear = 1985;
  Object.assign(p.persons[0].employee!, { grossTaxable: 60000, socialContrib: 7842, withholding: 15000, monthsCovered: 12 });
  time("computeTax (avec taux marginal)", 50, () => computeTax(p, params, 2026, app));
  time("computeTax (skipMarginal)", 50, () => computeTax(p, params, 2026, app, { skipMarginal: true }));
  const base = computeTax(p, params, 2026, app);
  time("findOpportunities", 20, () => findOpportunities(p, params, 2026, app, base));
});
