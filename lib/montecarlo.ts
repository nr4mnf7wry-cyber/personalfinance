// Simulation Monte Carlo du patrimoine — moteur pur, déterministe à graine fixe.
// Modèle : rendements mensuels log-normaux corrélés par classe d'actifs, rééquilibrage
// mensuel vers l'allocation cible, frais annuels, inflation constante, événements ponctuels.
// C'est une SIMULATION sous hypothèses, pas une prévision ni un conseil.

import { num } from "@/lib/format";
export type AssetKey = "equity" | "bond" | "cash" | "real_estate";
export const ASSET_LABEL: Record<AssetKey, string> = { equity: "Actions", bond: "Obligations", cash: "Liquidités", real_estate: "Immobilier" };
export type Assumption = { expectedReturnPct: number; volatilityPct: number };

// Hypothèses PAR DÉFAUT, illustratives et modifiables (rendements nominaux annuels moyens à
// long terme, ordre de grandeur des séries historiques européennes/mondiales). Elles ne
// prédisent rien : à adapter selon vos convictions.
export const DEFAULT_ASSUMPTIONS: Record<AssetKey, Assumption> = {
  equity: { expectedReturnPct: 6, volatilityPct: 15 },
  bond: { expectedReturnPct: 2.5, volatilityPct: 5 },
  cash: { expectedReturnPct: 1.5, volatilityPct: 0.5 },
  real_estate: { expectedReturnPct: 4, volatilityPct: 10 },
};
// Corrélations par défaut (actions, obligations, liquidités, immobilier)
export const DEFAULT_CORRELATION: number[][] = [
  [1, 0.2, 0, 0.5],
  [0.2, 1, 0.1, 0.2],
  [0, 0.1, 1, 0],
  [0.5, 0.2, 0, 1],
];
const KEYS: AssetKey[] = ["equity", "bond", "cash", "real_estate"];

export type McEvent = { yearOffset: number; amount: number; label: string }; // montant en euros d'aujourd'hui (+ entrée, − sortie)
export type McGoal = { name: string; target: number; yearOffset: number };   // cible en euros d'aujourd'hui
export type PensionTax = { yearOffset: number; amount: number } | null;      // taxe anticipative (montant nominal)

export type McInput = {
  startValue: number;
  monthlySavings: number;          // peut être négatif (prélèvements)
  savingsGrowthPct: number;        // hausse annuelle des versements
  years: number;
  allocation: Record<AssetKey, number>; // en %, somme 100
  assumptions: Record<AssetKey, Assumption>;
  correlation?: number[][];
  inflationPct: number;
  annualCostPct: number;
  events: McEvent[];
  goals: McGoal[];
  pensionTax?: PensionTax;
  // Plan d'actionnariat salarié (optionnel) : votre part est DANS monthlySavings (c'est votre argent) ;
  // le matching de l'employeur s'ajoute à part = versement plan × ratio. Ce n'est pas de l'épargne personnelle.
  employerPlan?: { monthlyOwn: number; matchingRatioPct: number } | null;
  runs: number;
  seed: number;
};

export type McOutput = {
  years: number[];
  nominal: { p10: number[]; p50: number[]; p90: number[] };
  real: { p10: number[]; p50: number[]; p90: number[] };
  deterministic: { nominal: number[]; real: number[] };
  goals: { name: string; target: number; yearOffset: number; probability: number }[];
  depletionProbability: number;
  employerContributionsTotal: number; // somme nominale des apports de l'employeur simulés (hors rendement)
  runs: number;
  warnings: string[];
};

/** Générateur pseudo-aléatoire mulberry32 — reproductible avec une graine. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cholesky(m: number[][]): number[][] {
  const n = m.length, L = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = m[i][j];
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    if (i === j) { if (s <= 0) throw new Error("Matrice de corrélation non définie positive"); L[i][j] = Math.sqrt(s); }
    else L[i][j] = s / L[j][j];
  }
  return L;
}

function quantile(sorted: Float64Array, q: number) {
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function validateInput(i: McInput): string[] {
  const w: string[] = [];
  const sum = KEYS.reduce((s, k) => s + (i.allocation[k] ?? 0), 0);
  if (Math.abs(sum - 100) > 0.01) w.push(`L'allocation totalise ${num(sum, 1)} % au lieu de 100 %.`);
  if (i.years < 1 || i.years > 70) w.push("Horizon hors limites (1 à 70 ans).");
  if (i.runs < 100 || i.runs > 50000) w.push("Nombre de simulations hors limites (100 à 50 000).");
  return w;
}

export function runMonteCarlo(input: McInput): McOutput {
  const errors = validateInput(input);
  if (errors.length) throw new Error(errors.join(" "));
  const months = Math.round(input.years * 12);
  const w = KEYS.map((k) => (input.allocation[k] ?? 0) / 100);
  // paramètres log-normaux mensuels : E[1+r] annuel = 1 + μ, volatilité σ
  const mu = KEYS.map((k) => {
    const m = input.assumptions[k].expectedReturnPct / 100, s = input.assumptions[k].volatilityPct / 100;
    const sigmaLog = Math.sqrt(Math.log(1 + (s * s) / ((1 + m) * (1 + m))));
    return { drift: (Math.log(1 + m) - (sigmaLog * sigmaLog) / 2) / 12, vol: sigmaLog / Math.sqrt(12) };
  });
  const L = cholesky(input.correlation ?? DEFAULT_CORRELATION);
  const costM = Math.pow(1 - input.annualCostPct / 100, 1 / 12);
  const inflM = Math.pow(1 + input.inflationPct / 100, 1 / 12);
  const eventsByMonth = new Map<number, number>();
  for (const e of input.events) {
    const m = Math.min(Math.max(Math.round(e.yearOffset * 12), 0), months);
    eventsByMonth.set(m, (eventsByMonth.get(m) ?? 0) + e.amount * Math.pow(1 + input.inflationPct / 100, e.yearOffset)); // en euros courants
  }
  const taxMonth = input.pensionTax ? Math.round(input.pensionTax.yearOffset * 12) : -1;
  const employerMonthly = input.employerPlan ? Math.max(input.employerPlan.monthlyOwn, 0) * Math.max(input.employerPlan.matchingRatioPct, 0) / 100 : 0;
  let employerContributionsTotal = 0;
  for (let m = 1; m <= months; m++) employerContributionsTotal += employerMonthly * Math.pow(1 + input.savingsGrowthPct / 100, Math.floor((m - 1) / 12));

  const step = (value: number, m: number, gross: number) => {
    let v = value * gross * costM;
    const year = Math.floor((m - 1) / 12);
    const growth = Math.pow(1 + input.savingsGrowthPct / 100, year);
    v += input.monthlySavings * growth;
    if (employerMonthly) v += employerMonthly * growth; // apport de l'employeur, distinct de votre épargne
    const ev = eventsByMonth.get(m); if (ev) v += ev;
    if (m === taxMonth && input.pensionTax) v -= input.pensionTax.amount;
    return v;
  };

  // chemin déterministe : même modèle (rééquilibrage mensuel), rendement espéré de chaque classe, sans volatilité
  const expGross = KEYS.reduce((s, k, i) => s + w[i] * Math.pow(1 + input.assumptions[k].expectedReturnPct / 100, 1 / 12), 0);
  const det: number[] = [input.startValue];
  { let v = input.startValue; const ev0 = eventsByMonth.get(0); if (ev0) v += ev0;
    for (let m = 1; m <= months; m++) { v = Math.max(step(v, m, expGross), 0); if (m % 12 === 0) det.push(v); } }

  const Y = input.years;
  const vals = new Float64Array(input.runs * (Y + 1));
  const rnd = mulberry32(input.seed);
  const gauss = () => { // Box-Muller
    let u = 0; while (u === 0) u = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
  };
  let depleted = 0;
  const z = new Array(4).fill(0);
  for (let r = 0; r < input.runs; r++) {
    let v = input.startValue; const ev0 = eventsByMonth.get(0); if (ev0) v += ev0;
    let hitZero = false;
    vals[r * (Y + 1)] = v;
    for (let m = 1; m <= months; m++) {
      for (let i = 0; i < 4; i++) z[i] = gauss();
      let gross = 0;
      for (let i = 0; i < 4; i++) {
        if (w[i] === 0) continue;
        let c = 0; for (let k = 0; k <= i; k++) c += L[i][k] * z[k];
        gross += w[i] * Math.exp(mu[i].drift + mu[i].vol * c);
      }
      v = step(v, m, gross);
      if (v <= 0) { v = 0; hitZero = true; }
      if (m % 12 === 0) vals[r * (Y + 1) + m / 12] = v;
    }
    if (hitZero) depleted++;
  }

  const years = Array.from({ length: Y + 1 }, (_, i) => i);
  const nominal = { p10: [] as number[], p50: [] as number[], p90: [] as number[] };
  const real = { p10: [] as number[], p50: [] as number[], p90: [] as number[] };
  const col = new Float64Array(input.runs);
  const sortedByYear: Float64Array[] = [];
  for (const y of years) {
    for (let r = 0; r < input.runs; r++) col[r] = vals[r * (Y + 1) + y];
    const s = Float64Array.from(col).sort();
    sortedByYear.push(s);
    const d = Math.pow(1 + input.inflationPct / 100, y);
    const q = [0.1, 0.5, 0.9].map((p) => quantile(s, p));
    nominal.p10.push(q[0]); nominal.p50.push(q[1]); nominal.p90.push(q[2]);
    real.p10.push(q[0] / d); real.p50.push(q[1] / d); real.p90.push(q[2] / d);
  }
  // objectifs en euros d'aujourd'hui : comparés à la valeur réelle à l'échéance
  const goals = input.goals.map((g) => {
    const y = Math.min(Math.max(Math.round(g.yearOffset), 0), Y);
    const threshold = g.target * Math.pow(1 + input.inflationPct / 100, y);
    const s = sortedByYear[y];
    let lo = 0, hi = s.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (s[mid] < threshold) lo = mid + 1; else hi = mid; }
    return { ...g, yearOffset: y, probability: (s.length - lo) / s.length };
  });
  return {
    years, nominal, real,
    deterministic: { nominal: det, real: det.map((v, y) => v / Math.pow(1 + input.inflationPct / 100, y)) },
    goals, depletionProbability: depleted / input.runs, runs: input.runs, warnings: [], employerContributionsTotal,
  };
}

/**
 * Taxe anticipative d'épargne-pension (fonds) : taux × versements capitalisés au rendement
 * fictif jusqu'à l'échéance (60 ans). Paramètres issus du module fiscal.
 */
export function pensionAdvanceTax(contributions: { year: number; amount: number }[], taxYear: number, ratePct: number, fictiveReturnPct: number) {
  const base = contributions.filter((c) => c.year <= taxYear).reduce((s, c) => s + c.amount * Math.pow(1 + fictiveReturnPct / 100, taxYear - c.year), 0);
  return { base, tax: base * ratePct / 100 };
}
