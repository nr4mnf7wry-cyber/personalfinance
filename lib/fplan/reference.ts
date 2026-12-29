// Plan pluriannuel — Référence d'une année = base de l'année précédente × hypothèses (pur, testé : tests/fplan/reference.test.ts).
//  Mode de calcul selon la ligne :
//   • contract (charge fixe) : échéancier de l'année (fréquence, fin de contrat, exceptions — lib/calendar/fixedCosts) ×
//     changements de prix ciblés (contract_change dès le mois indiqué, inflation_category ciblée), cumulés depuis N+1.
//   • project : montants prévus de l'année (aucune hypothèse).
//   • tax : résultat attendu de Fiscalité pour l'année (hypothèse « tax ») ; inconnu → null.
//   • investment_income : hypothèse « investment_income » de l'année, sinon reconduit (signalé).
//   • chain (salaire, catégories, autres revenus) : base × hypothèses.
//       Salaire : indexation et hausse (en % dès le mois indiqué) avec report de l'année précédente :
//         ratio = P(N)[déc.] × ΣP(N+1) / ΣP(N), P(y)[k] = Π (k ≥ mois ? 1 + v : 1) — base supposée constante dans l'année.
//       Prime (ligne « …:bonus » ou cible = clé) : montant de l'hypothèse « bonus ».
//       Charges (fixes hors échéancier, variables) : inflation de la catégorie, sinon du pilier, sinon générale (moyenne annuelle).
//       Changement de prix ciblé (contract_change) : comme une indexation (dès le mois, avec report).
//   Puis ponctuels connus de l'année (en plus) et événements de vie (début, arrêt, changement dès leur mois ; un événement
//   déjà passé — au plus tard le dernier mois complet — est dans le réel et n'est pas réappliqué, sauf ligne nouvelle).
//  Hypothèse à null : aucun effet, drapeau « driver_missing » (jamais remplacée en silence).
import { flag, monthShort, newExplain, pctLabel, step } from "@/lib/fplan/explain";
import type { LandingResult } from "@/lib/fplan/landing";
import type { AsOf, Driver, DriverType, Explain, LifeEvent, PlanLine, PlanSettings, ScheduleItem } from "@/lib/fplan/types";
import { r2 } from "@/lib/num";

export type LineMode = "contract" | "project" | "tax" | "investment_income" | "chain";
export function lineMode(line: PlanLine): LineMode {
  if (line.source.kind === "fixed_cost") return "contract";
  if (line.source.kind === "project" || line.group === "projets") return "project";
  if (line.source.kind === "tax") return "tax";
  if (line.source.kind === "investment_income") return "investment_income";
  return "chain";
}
export const isSalary = (l: PlanLine) => l.source.kind === "salary" || l.key.startsWith("rev:salary:");
export const isMemo = (l: PlanLine) => l.key.endsWith(":gross");

/** Arrondi des chiffres de plan (réglage roundTo, ex. 10 €) ; jamais appliqué au réel. */
export const roundPlan = (v: number | null, roundTo: number) => (v == null ? null : roundTo > 0 ? r2(Math.round(v / roundTo) * roundTo) : r2(v));

export type YearRef = { raw: number | null; underlying: number | null; explain: Explain };
type Ctx = { drivers: Driver[]; events: LifeEvent[]; schedule: ScheduleItem[]; asOf: AsOf; isNewLine?: boolean };

// Cibles nommées des réglages (Paramètres › Hypothèses) → sous-lignes du salaire
const SALARY_TARGET_SUFFIX: Record<string, string> = { holiday_pay: ":pecule", thirteenth_month: ":treizieme" };
const matches = (d: Driver, line: PlanLine) => d.target === line.key || (d.target != null && d.target === line.source.id) || (d.target != null && d.target === line.label)
  || (d.target != null && SALARY_TARGET_SUFFIX[d.target] != null && line.key.startsWith("rev:salary:") && line.key.endsWith(SALARY_TARGET_SUFFIX[d.target]));
const isOneOff = (s: ScheduleItem) => s.kind !== "recurring";
const sumItems = (xs: ScheduleItem[]) => xs.reduce((a, s) => a + s.amount, 0);

/** Hypothèses « par paliers » (indexation, hausse, changement de prix) d'une année applicables à la ligne. */
function stepDrivers(line: PlanLine, drivers: Driver[], y: number) {
  return drivers.filter((d) => d.year === y && (
    (isSalary(line) && (d.type === "indexation" || d.type === "raise") && (d.target == null || d.target === line.person || matches(d, line)))
    || (d.type === "contract_change" && matches(d, line))));
}
const monthOf = (d: Driver, ex: Explain) => { if (d.month == null) { flag(ex, `driver_month_missing:${d.type}:${d.year}`); return 1; } return Math.min(12, Math.max(1, d.month)); };
/** Profil de niveau dans l'année : P[k] = Π (k ≥ mois ? 1 + v : 1), k = 1…12. */
function profile(ds: Driver[], ex: Explain) {
  const p = new Array(12).fill(1);
  for (const d of ds) { if (d.value == null) continue; const m = monthOf(d, ex); for (let k = m; k <= 12; k++) p[k - 1] *= 1 + d.value / 100; }
  return p;
}
const TYPE_LABEL: Partial<Record<DriverType, string>> = { indexation: "Indexation", raise: "Hausse", contract_change: "Changement de prix", inflation: "Inflation", inflation_pillar: "Inflation du pilier", inflation_category: "Inflation de la catégorie" };

/** Taux d'inflation applicable à une charge (catégorie > pilier > générale), null = à compléter. */
function inflationFor(line: PlanLine, drivers: Driver[], y: number, generalAllowed: boolean) {
  const ys = drivers.filter((d) => d.year === y);
  return ys.find((d) => d.type === "inflation_category" && matches(d, line))
    ?? (line.pillar ? ys.find((d) => d.type === "inflation_pillar" && d.target === line.pillar) : undefined)
    ?? (generalAllowed ? ys.find((d) => d.type === "inflation" && d.target == null) : undefined);
}

/** Montant de l'année Y pour une ligne en mode « contract » : échéancier × changements de prix ciblés cumulés depuis N+1. */
function contractVector(line: PlanLine, Y: number, ctx: Ctx, ex: Explain) {
  const vec = new Array(12).fill(0);
  const items = ctx.schedule.filter((s) => s.year === Y);
  for (const it of items) {
    let f = 1;
    for (const d of ctx.drivers) {
      if (d.year <= ctx.asOf.year || d.year > Y || d.value == null || !matches(d, line)) continue;
      if (d.type === "contract_change" && (d.year < Y || it.month >= monthOf(d, ex))) f *= 1 + d.value / 100;
      if (d.type === "inflation_category") f *= 1 + d.value / 100;
    }
    vec[it.month - 1] += it.amount * f;
  }
  const rawSched = sumItems(items);
  step(ex, `Échéancier ${Y}`, r2(rawSched));
  for (const d of ctx.drivers) if (d.year > ctx.asOf.year && d.year <= Y && matches(d, line) && (d.type === "contract_change" || d.type === "inflation_category")) {
    if (d.value == null) flag(ex, `driver_missing:${d.type}:${d.year}`);
    else step(ex, `${TYPE_LABEL[d.type]} ${pctLabel(d.value)}${d.type === "contract_change" ? ` dès ${monthShort(d.month ?? 1)} ${d.year}` : ` (${d.year})`}`, r2(vec.reduce((a, b) => a + b, 0)));
  }
  // Fin de contrat : dernière échéance de l'année avant décembre et plus rien ensuite
  const last = Math.max(0, ...items.map((s) => s.month));
  const later = ctx.schedule.some((s) => s.year > Y);
  if (items.length && last < 12 && !later) step(ex, `Fin du contrat en ${monthShort(last)} ${Y}`, r2(vec.reduce((a, b) => a + b, 0)));
  if (!items.length && ctx.schedule.some((s) => s.year === Y - 1)) step(ex, `Contrat terminé en ${Y - 1}`, 0);
  return vec;
}

/** Ratio d'une année sur la précédente pour les hypothèses par paliers (avec report), et étapes de la trace. */
function stepRatio(line: PlanLine, Y: number, ctx: Ctx, ex: Explain, base: number) {
  const prev = stepDrivers(line, ctx.drivers, Y - 1), cur = stepDrivers(line, ctx.drivers, Y);
  if (isSalary(line) && !ctx.drivers.some((d) => d.type === "indexation" && d.year === Y - 1)) flag(ex, `carry_over_unknown:indexation:${Y - 1}`);
  for (const d of [...prev, ...cur]) if (d.value == null) flag(ex, `driver_missing:${d.type}:${d.year}`);
  const pp = profile(prev, ex), pc = profile(cur, ex); const n0 = ex.steps.length;
  const carry = pp[11] * 12 / pp.reduce((a, b) => a + b, 0);
  let v = base;
  if (Math.abs(carry - 1) > 1e-12) { v *= carry; step(ex, `Report des hausses ${Y - 1} (année pleine)`, r2(v)); }
  for (const d of cur) {
    if (d.value == null) continue;
    const m = monthOf(d, ex); const f = 1 + (d.value / 100) * (13 - m) / 12;
    v *= f; step(ex, `${TYPE_LABEL[d.type]} ${pctLabel(d.value)} dès ${monthShort(m)} ${Y}`, r2(v));
  }
  // valeur exacte (produit des profils) : les étapes ci-dessus en donnent le détail
  const exact = base * pp[11] * pc.reduce((a, b) => a + b, 0) / pp.reduce((a, b) => a + b, 0);
  if (ex.steps.length > n0) ex.steps[ex.steps.length - 1].value = r2(exact);
  return exact;
}

/** Base « chain » de l'année Y à partir de la base (hors ponctuels et événements) de Y − 1. */
function chainValue(line: PlanLine, Y: number, base: number, ctx: Ctx, ex: Explain) {
  let v = base;
  if (isSalary(line) || ctx.drivers.some((d) => d.type === "contract_change" && matches(d, line) && (d.year === Y || d.year === Y - 1))) v = stepRatio(line, Y, ctx, ex, v);
  const bonus = ctx.drivers.find((d) => d.type === "bonus" && d.year === Y && (matches(d, line) || (d.target == null && line.key.endsWith(":bonus"))));
  if (bonus) {
    if (bonus.value == null) flag(ex, `driver_missing:bonus:${Y}`);
    else { v = bonus.value; step(ex, `Hypothèse de prime ${Y}`, r2(v)); }
  }
  const cost = line.group === "fixes" || line.group === "variables";
  if (cost || !isSalary(line)) {
    const d = inflationFor(line, ctx.drivers, Y, cost);
    if (d && d.value != null) { v *= 1 + d.value / 100; step(ex, `${TYPE_LABEL[d.type]} ${pctLabel(d.value)} (${Y})`, r2(v)); }
    else if (cost) flag(ex, `driver_missing:inflation:${Y}`);
  }
  return v;
}

/** Applique les événements de vie de l'année Y (vecteur mensuel modifié en place). */
function applyEvents(line: PlanLine, Y: number, vec: number[], ctx: Ctx, ex: Explain) {
  const evs = [...ctx.events].sort((a, b) => a.date.localeCompare(b.date));
  for (const e of evs) {
    const [ey, em] = e.date.split("-").map(Number);
    if (!ey || !em || ey > Y) continue;
    for (const eff of e.effects) {
      const key = typeof eff.line === "string" ? eff.line : eff.line.newLine.key;
      if (key !== line.key) continue;
      if (ey * 12 + em <= ctx.asOf.year * 12 + ctx.asOf.month && !ctx.isNewLine) { flag(ex, `event_past:${e.id}`); continue; }
      const from = ey < Y ? 1 : em; const before = vec.reduce((a, b) => a + b, 0);
      for (let k = from; k <= 12; k++) {
        if (eff.kind === "stop") vec[k - 1] = 0;
        else if (eff.kind === "start" || (eff.kind === "change" && eff.amountPerMonth != null)) {
          if (eff.amountPerMonth == null) { flag(ex, `event_amount_missing:${e.id}`); break; }
          vec[k - 1] += eff.amountPerMonth;
        } else if (eff.kind === "change" && eff.pct != null) vec[k - 1] *= 1 + eff.pct / 100;
        else { flag(ex, `event_amount_missing:${e.id}`); break; }
      }
      const after = vec.reduce((a, b) => a + b, 0);
      if (Math.abs(after - before) > 0.0049) step(ex, `${e.label} (${monthShort(em)} ${ey})`, r2(after));
    }
  }
}

/** Référence de l'année Y d'une ligne à partir de la base (hors ponctuels et événements) de l'année précédente. */
export function yearReference(line: PlanLine, Y: number, base: number | null, ctx: Ctx, ex: Explain = newExplain()): YearRef {
  const mode = lineMode(line);
  if (mode === "project") {
    const v = sumItems(ctx.schedule.filter((s) => s.year === Y));
    step(ex, `Montants prévus ${Y}`, r2(v));
    return { raw: v, underlying: v, explain: ex };
  }
  if (mode === "tax") {
    const d = ctx.drivers.find((x) => x.type === "tax" && x.year === Y && (x.target == null || matches(x, line)));
    if (!d || d.value == null) { flag(ex, `tax_unknown:${Y}`); step(ex, `Fiscalité ${Y}`, null); return { raw: null, underlying: null, explain: ex }; }
    step(ex, `Fiscalité ${Y} (paiement + / remboursement −)`, d.value);
    return { raw: d.value, underlying: d.value, explain: ex };
  }
  let vec: number[]; let underlying: number | null;
  if (mode === "contract") { vec = contractVector(line, Y, ctx, ex); underlying = vec.reduce((a, b) => a + b, 0); }
  else if (mode === "investment_income") {
    const d = ctx.drivers.find((x) => x.type === "investment_income" && x.year === Y && (x.target == null || matches(x, line)));
    if (d) { underlying = d.value; if (d.value == null) flag(ex, `driver_missing:investment_income:${Y}`); else step(ex, `Revenus de placements ${Y}`, d.value); }
    else { underlying = base; flag(ex, `carried_forward:${Y}`); step(ex, `Reconduit ${Y}`, base == null ? null : r2(base)); }
    if (underlying == null) return { raw: null, underlying: null, explain: ex };
    vec = new Array(12).fill(underlying / 12);
  } else {
    if (base == null) { flag(ex, "base_unknown"); step(ex, `Référence ${Y}`, null); return { raw: null, underlying: null, explain: ex }; }
    underlying = chainValue(line, Y, base, ctx, ex);
    vec = new Array(12).fill(underlying / 12);
  }
  applyEvents(line, Y, vec, ctx, ex);
  let raw = vec.reduce((a, b) => a + b, 0);
  if (mode === "chain" || mode === "investment_income") {
    const extra = sumItems(ctx.schedule.filter((s) => s.year === Y && isOneOff(s)));
    if (extra !== 0) { raw += extra; step(ex, `Ponctuels prévus ${Y} (en plus)`, r2(raw)); }
  }
  return { raw, underlying, explain: ex };
}

export type ReferenceResult = { year: number; value: number | null; raw: number | null; underlying: number | null; asOf: AsOf; explain: Explain };

/** Référence N+1 = Atterrissage N (hors ponctuels de N) × hypothèses, + échéancier, ponctuels et événements de N+1.
 *  `schedule` peut contenir toutes les années : seule N+1 (et la suite, pour détecter une fin de contrat) est lue. */
export function reference(line: PlanLine, landingN: LandingResult, drivers: Driver[], events: LifeEvent[], schedule: ScheduleItem[],
  settings: Pick<PlanSettings, "roundTo">, opts: { isNewLine?: boolean } = {}): ReferenceResult {
  const N = landingN.year; const Y = N + 1; const ex = newExplain(); const asOf = { year: N, month: landingN.asOfMonth };
  const mode = lineMode(line);
  let base: number | null = null;
  step(ex, `Atterrissage ${N}`, landingN.landing);
  if (mode === "chain" || mode === "investment_income") {
    if (landingN.landing != null) {
      base = landingN.landing - landingN.oneOffs;
      if (landingN.oneOffs !== 0) step(ex, `Hors ponctuels ${N}`, r2(base));
    }
    for (const f of landingN.explain.flags) if (f === "incomplete" || f === "run_rate_first_year") flag(ex, f);
  }
  const r = yearReference(line, Y, base, { drivers, events, schedule, asOf, isNewLine: opts.isNewLine }, ex);
  const value = roundPlan(r.raw, settings.roundTo);
  step(ex, `Référence ${Y}`, value);
  return { year: Y, value, raw: r.raw == null ? null : r2(r.raw), underlying: r.underlying == null ? null : r2(r.underlying), asOf, explain: ex };
}
