// Jeu de données fictif du plan pluriannuel (tests et banc) : ~80 lignes, 10 ans, réel 2025 complet et 2026 jusqu'en septembre.
import type { FixedCost } from "@/lib/calendar/fixedCosts";
import { DEFAULT_ASSUMPTIONS } from "@/lib/finance/montecarlo";
import { fixedCostLines, fromFixedCosts } from "@/lib/fplan/adapters";
import type { PlanInput } from "@/lib/fplan/computePlan";
import { DEFAULT_PLAN_SETTINGS } from "@/lib/fplan/settings";
import type { Driver, MonthActual, Pillar, PlanLine, ScheduleItem } from "@/lib/fplan/types";

const PILLARS: Pillar[] = ["essentiel", "plaisir", "culture", "imprevu"];
export function fixture(opts: { horizon?: number; variables?: number; fixed?: number } = {}): PlanInput {
  const asOf = { year: 2026, month: 9 };
  const nVar = opts.variables ?? 44, nFix = opts.fixed ?? 20;
  const lines: PlanLine[] = []; const actuals: PlanInput["actuals"] = {}; const schedules: Record<string, ScheduleItem[]> = {};
  const series = (f: (y: number, m: number) => number | null): MonthActual[] => {
    const out: MonthActual[] = [];
    for (let m = 1; m <= 12; m++) out.push({ year: 2025, month: m, amount: f(2025, m), complete: true });
    for (let m = 1; m <= asOf.month; m++) out.push({ year: 2026, month: m, amount: f(2026, m), complete: m !== 8 });
    return out;
  };
  // Salaire : regroupement net + sous-lignes, et mémo brut
  for (const p of [0, 1]) {
    const parent = `rev:salary:${p}`; const net = 2800 + p * 400;
    lines.push({ key: parent, group: "revenus", label: `Salaire net ${p}`, person: String(p), method: "schedule", phasing: { kind: "even" }, source: { kind: "salary", id: String(p) } });
    lines.push({ key: `${parent}:normal`, parent, group: "revenus", label: "Salaire", person: String(p), method: "schedule", phasing: { kind: "even" }, source: { kind: "salary", id: String(p) } });
    actuals[`${parent}:normal`] = series((y) => (y === 2025 ? net : net * 1.02));
    schedules[`${parent}:normal`] = Array.from({ length: 3 }, (_, i) => ({ year: 2026, month: 10 + i, amount: net * 1.02, kind: "recurring" as const }));
    lines.push({ key: `${parent}:pecule`, parent, group: "revenus", label: "Pécule", person: String(p), method: "schedule", phasing: { kind: "months", months: [6] }, source: { kind: "salary", id: String(p) } });
    actuals[`${parent}:pecule`] = series((y, m) => (m === 6 ? net * 0.9 : 0));
    schedules[`${parent}:pecule`] = [];
    lines.push({ key: `${parent}:treizieme`, parent, group: "revenus", label: "13e mois", person: String(p), method: "schedule", phasing: { kind: "months", months: [12] }, source: { kind: "salary", id: String(p) } });
    actuals[`${parent}:treizieme`] = series((y, m) => (y === 2025 && m === 12 ? net : 0));
    schedules[`${parent}:treizieme`] = [{ year: 2026, month: 12, amount: net * 1.02, kind: "recurring" }];
    lines.push({ key: `${parent}:gross`, group: "revenus", label: `Salaire brut ${p}`, person: String(p), method: "schedule", phasing: { kind: "even" }, source: { kind: "salary", id: String(p) } });
    actuals[`${parent}:gross`] = series((y) => (y === 2025 ? net * 1.6 : net * 1.6 * 1.02));
    schedules[`${parent}:gross`] = Array.from({ length: 3 }, (_, i) => ({ year: 2026, month: 10 + i, amount: net * 1.6 * 1.02, kind: "recurring" as const }));
  }
  for (let i = 0; i < 4; i++) {
    const key = `rev:cat:Autre${i}`;
    lines.push({ key, group: "revenus", label: `Autre revenu ${i}`, method: "run_rate", phasing: { kind: "even" }, source: { kind: "category", id: `Autre${i}` } });
    actuals[key] = series((y, m) => 50 + i * 10 + (m % 3));
  }
  lines.push({ key: "rev:inv:dividends", group: "revenus", label: "Dividendes", method: "last_year", phasing: { kind: "seasonal" }, source: { kind: "investment_income", id: "dividends" } });
  actuals["rev:inv:dividends"] = series((y, m) => (m % 3 === 0 ? 120 : 0));
  // Charges fixes (vraies occurrences : fréquences, fins, exceptions)
  const fcs: FixedCost[] = Array.from({ length: nFix }, (_, i) => ({ id: `fc${i}`, name: `Charge ${i}`, category: `Fixe${i % 5}`, amount: 30 + i * 17, dayOfMonth: 1 + (i % 28),
    frequency: i % 7 === 0 ? "yearly" : i % 5 === 0 ? "quarterly" : "monthly", startYear: 2024, startMonth: 1 + (i % 12), endDate: i % 6 === 0 ? `${2027 + (i % 3)}-06-30` : null,
    autoPaid: true, provision: false, overrides: i === 3 ? { "2027-02": { amount: 999 } } : null, confirmed: true, archived: false }));
  const fYears = Array.from({ length: 13 }, (_, i) => 2025 + i);
  const fs = fromFixedCosts(fcs, fYears);
  for (const l of fixedCostLines(fcs)) {
    lines.push(l); schedules[l.key] = fs[l.key] ?? [];
    actuals[l.key] = series((y, m) => (schedules[l.key].find((s) => s.year === y && s.month === m)?.amount ?? 0));
  }
  lines.push({ key: "fix:tax:ipp", group: "fixes", label: "Impôt (régularisation)", method: "schedule", phasing: { kind: "months", months: [6] }, source: { kind: "tax", id: "ipp" } });
  actuals["fix:tax:ipp"] = series(() => 0); schedules["fix:tax:ipp"] = [];
  // Charges variables par pilier (regroupements)
  for (const p of PILLARS) lines.push({ key: `var:pillar:${p}`, group: "variables", label: p, method: "seasonal", phasing: { kind: "seasonal" }, source: { kind: "manual" } });
  for (let i = 0; i < nVar; i++) {
    const pillar = PILLARS[i % 4]; const key = `var:cat:Cat${i}`;
    lines.push({ key, parent: `var:pillar:${pillar}`, group: "variables", label: `Catégorie ${i}`, pillar, method: "seasonal", phasing: { kind: "seasonal" }, source: { kind: "category", id: `Cat${i}` } });
    actuals[key] = series((y, m) => (i === 5 && y === 2026 && m === 4 ? null : 20 + i * 3 + ((m * (i + 1)) % 17) * (y === 2026 ? 1.05 : 1)));
    if (i % 9 === 0) schedules[key] = [{ year: 2026, month: 11, amount: 400, kind: "one_off" }, { year: 2028, month: 3, amount: 900, kind: "one_off" }];
  }
  // Projets
  for (let i = 0; i < 3; i++) {
    const key = `proj:goal:g${i}`;
    lines.push({ key, group: "projets", label: `Projet ${i}`, method: "schedule", phasing: { kind: "schedule" }, source: { kind: "project", id: `g${i}` } });
    actuals[key] = series(() => 0); schedules[key] = [{ year: 2028 + i * 2, month: 6, amount: 5000 + i * 3000, kind: "one_off" }];
  }
  const drivers: Driver[] = [];
  for (let y = 2026; y <= 2037; y++) {
    drivers.push({ type: "indexation", year: y, value: 2, month: 1, source: { label: "Fictif", date: "2026-12-29" } });
    drivers.push({ type: "inflation", year: y, value: 2.1 });
    drivers.push({ type: "inflation_pillar", year: y, value: 3, target: "essentiel" });
    drivers.push({ type: "tax", year: y, value: y % 2 ? 450 : -300, target: "fix:tax:ipp" });
  }
  drivers.push({ type: "raise", year: 2027, value: 3, month: 4, target: "0" });
  drivers.push({ type: "contract_change", year: 2027, value: 5, month: 7, target: "fix:fc:fc1" });
  return {
    asOf, settings: { ...DEFAULT_PLAN_SETTINGS, horizon: opts.horizon ?? 10, allocation: { ...DEFAULT_PLAN_SETTINGS.allocation, reserveMonths: 3, prepayment: 1200 } },
    lines, actuals, schedules, drivers,
    events: [
      { id: "naissance", date: "2028-03", label: "Naissance", effects: [{ line: "var:cat:Cat0", kind: "change", amountPerMonth: 250 }, { line: { newLine: { key: "var:cat:Crèche", group: "variables", label: "Crèche", pillar: "essentiel", method: "manual", phasing: { kind: "even" }, source: { kind: "manual" } } }, kind: "start", amountPerMonth: 450 }] },
      { id: "vente", date: "2030-01", label: "Fin du revenu 3", effects: [{ line: "rev:cat:Autre3", kind: "stop" }] },
    ],
    overrides: [{ line: "var:cat:Cat2", year: 2027, value: 999, note: "Test", baseRefAtOverride: 0 }, { line: "fix:fc:fc4", year: 2029, value: 100, baseRefAtOverride: null }],
    allocation: { reserveNow: 4000, pensionTaxEfficient: 1050, debts: [{ id: "d", remaining: 8000 }] },
    goals: [
      { id: "g0", name: "Projet 0", priority: 1, type: "project", target: 5000, current: 1000, targetYear: 2028, lineKey: "proj:goal:g0" },
      { id: "g1", name: "Projet 1", priority: 2, type: "project", target: 8000, current: 0, targetYear: 2030, lineKey: "proj:goal:g1" },
      { id: "w", name: "Capital", priority: 3, type: "wealth", target: 150000, current: 20000, targetYear: 2036 },
      { id: "v", name: "Voyage", priority: 4, type: "project", target: 4000, current: 0, targetYear: 2027 },
    ],
    assumptions: { assets: DEFAULT_ASSUMPTIONS, inflationPct: 2, portfolio: { equity: 70, bond: 20, cash: 10, real_estate: 0 } },
    monteCarlo: null,
  };
}
