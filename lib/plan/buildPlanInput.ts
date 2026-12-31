// Plan pluriannuel — assemblage des entrées du calcul (PlanInput) à partir des données de l'application (pur, testé :
// tests/plan-C.test.ts). Aucune règle recalculée ici : chaque morceau vient d'un adaptateur de lib/fplan/adapters
// (charges fixes, réel et mois complets, projets, salaire, dividendes) ; ce module ne fait que les réunir.
//  • Année de base N = année de plan − 1 ; dernier mois complet : décembre si N est passée, sinon le mois précédent.
//  • Source illisible ou absente → ses lignes manquent et un drapeau le dit (jamais 0 à la place).
//  • Charges variables regroupées par pilier Kakeibo (« var:pillar:<pilier> », « none » = non classé).
//  • Impôt : ligne « fix:tax:ipp » ; hypothèse « tax » de l'année Y = résultat IPP des revenus Y − 1 (Fiscalité,
//    + paiement / − remboursement) ; inconnu → null, signalé (jamais l'année précédente reconduite en silence).
//  • Ménage : salaire net planifié d'un membre qui partage le module « plan » → ligne « rev:salary:partner » en lecture
//    seule (montants de SON plan actif, par an ; au-delà de son horizon : reconduit, signalé). Ignorée si votre registre
//    de salaire contient déjà la personne 1 (jamais deux fois).
//  • Une ligne par nom : charge fixe et catégorie de même nom fusionnées (adapters.mergeSameName).
//  • Version (active ou brouillon) : méthodes, répartitions et modifications enregistrées reprises par clé de ligne.
import type { FixedCost } from "@/lib/calendar/fixedCosts";
import { PILLAR_LABEL } from "@/lib/calendar/month";
import { computeMonthTotals, type Balance } from "@/lib/finance/aggregate";
import type { AssetKey, Assumption } from "@/lib/finance/montecarlo";
import { actualsFromEntries, fixedCostLines, fromFixedCosts, investmentIncomeInputs, mergeParts, mergeSameName, plannedOneOffs, sameNameKey, projectInputs, salaryInputs,
  type CategoryRow, type DayRow, type EntryRow, type PlanParts } from "@/lib/fplan/adapters";
import type { PlanGoal, PlanInput } from "@/lib/fplan/computePlan";
import type { AsOf, Driver, LifeEvent, LineKey, Override, PlanLine, PlanSettings, ScheduleItem } from "@/lib/fplan/types";
import type { Rates } from "@/lib/fx/rates";
import { projectSpending, type GoalRow } from "@/lib/goals/current";
import { monthKey } from "@/lib/month";
import type { Ledger } from "@/lib/tax/salarySchema";

export type PlannedRow = { year: number; month: number; group: string; category: string; amount: number; name?: string; projectId?: string | null };
export type DividendRow = { date: string; gross: number; withholdingTax: number; currency: string; fxRateToEur?: number | null };
export type SavedLineLike = { key: string; label?: string; person?: string | null; group?: PlanLine["group"]; method: PlanLine["method"]; methodOverridden?: boolean; phasing: PlanLine["phasing"];
  cells: { year: number; refValue: number | null; userValue: number | null; overridden: boolean; note?: string | null; baseRefAtOverride?: number | null }[] };
export type PartnerPlan = { id: string; name: string; plan: { baseYear: number; salary: { year: number; annual: number | null }[] } | null };

export type PlanInputRaw = {
  planYear: number; today: { year: number; month: number };
  settings: PlanSettings; drivers: Driver[]; events: LifeEvent[];
  entries: EntryRow[] | null; balances: Balance[] | null; categories: CategoryRow[] | null;
  days: DayRow[] | null; planned: PlannedRow[] | null; fixedCosts: FixedCost[] | null;
  /** null = registre illisible (lecture en échec) ; un registre absent est un registre vide */
  ledgers: { n1: Ledger | null; n: Ledger | null } | null;
  goals: { row: GoalRow; target: number | null; current: number | null }[] | null;
  dividends: DividendRow[] | null; rates: Rates;
  /** résultat IPP par année de revenus (+ à payer, − remboursement), date du calcul */
  taxResults: Record<number, { value: number | null; date: string | null }>;
  version: { lines: SavedLineLike[] } | null;
  assumptions: { assets: Record<AssetKey, Assumption>; inflationPct: number }; portfolio: Record<AssetKey, number> | null;
  reserveNow: number | null; pension: { year: number; value: number | null } | null; debts: { id: string; remaining: number | null }[] | null;
  partner: PartnerPlan | null;
  /** compte à deux : premier mois (AAAA-MM) saisi par les deux ; avant, les charges sont celles d'une seule personne */
  bothSince?: string | null;
  monteCarlo?: { runs: number; seed: number } | null;
};
export type InputFlag = { code: string; label: string };
export type BuiltPlanInput = { input: PlanInput; flags: InputFlag[]; readOnly: LineKey[]; baseYear: number; alias: Record<LineKey, LineKey> };

export const TAX_LINE = "fix:tax:ipp";
export const PARTNER_LINE = "rev:salary:partner";
const PERSONS = [{ index: 0, label: "Vous" }, { index: 1, label: "Partenaire" }];

/** Dernier mois complet de l'année de base : décembre si elle est passée, sinon le mois précédent (0 = aucun). */
export function asOfFor(planYear: number, today: { year: number; month: number }): AsOf | null {
  const N = planYear - 1;
  if (N < today.year) return { year: N, month: 12 };
  if (N === today.year) return { year: N, month: today.month - 1 };
  return null; // plan au-delà de l'an prochain : pas d'atterrissage possible
}

/** Catégories prévues (planificateur) sans aucune saisie : une saisie à 0 dans un mois déjà saisi crée leur ligne
 *  (mois saisis = 0 connu, mois non saisis = inconnu, comme les autres catégories). */
function withPlannedCategories(entries: EntryRow[], planned: PlannedRow[], excluded: Set<string>, asOf: AsOf): EntryRow[] {
  const inRange = (e: { year: number; month: number }) => e.year === asOf.year - 1 || (e.year === asOf.year && e.month <= asOf.month);
  const first = entries.find(inRange); if (!first) return entries;
  const have = new Set(entries.map((e) => `${e.group}|${e.category}`));
  const extra: EntryRow[] = [];
  for (const p of planned) {
    if (p.projectId || !["revenus", "fixes", "variables"].includes(p.group) || (p.group === "revenus" && excluded.has(p.category))) continue;
    const k = `${p.group}|${p.category}`; if (have.has(k)) continue; have.add(k);
    extra.push({ year: first.year, month: first.month, group: p.group as EntryRow["group"], category: p.category, amount: 0 });
  }
  return extra.length ? [...entries, ...extra] : entries;
}

/** Regroupements par pilier des charges variables (parents « var:pillar:* »). */
function pillarParents(lines: PlanLine[]): PlanLine[] {
  const out: PlanLine[] = []; const seen = new Set<string>();
  for (const l of lines) {
    if (l.group !== "variables" || l.parent || !l.key.startsWith("var:cat:")) { out.push(l); continue; }
    const p = l.pillar ?? "none"; const parent = `var:pillar:${p}`;
    if (!seen.has(parent)) { seen.add(parent); out.push({ key: parent, group: "variables", label: PILLAR_LABEL[p], pillar: l.pillar ?? null, method: "seasonal", phasing: { kind: "seasonal" }, source: { kind: "manual" } }); }
    out.push({ ...l, parent });
  }
  // parents d'abord dans leur groupe : l'ordre d'affichage suit l'ordre des lignes
  return out;
}

function partnerParts(partner: PartnerPlan, years: number[], drivers: Driver[], flags: InputFlag[]): PlanParts {
  const parts: PlanParts = { lines: [], actuals: {}, schedules: {} };
  if (!partner.plan) return parts;
  parts.lines.push({ key: PARTNER_LINE, group: "revenus", label: `Salaire net · ${partner.name}`, person: "partner", method: "run_rate",
    phasing: { kind: "even" }, source: { kind: "investment_income", id: `household:${partner.id}` } });
  // Montants de son plan actif par an (hypothèse ciblée sur la ligne) ; au-delà de son horizon : reconduit (signalé par le calcul)
  for (const y of years) {
    const s = partner.plan.salary.find((x) => x.year === y);
    if (s) drivers.push({ type: "investment_income", year: y, value: s.annual, target: PARTNER_LINE, source: { label: `Plan de ${partner.name} (partagé)`, date: `${partner.plan.baseYear}-01-01` } });
  }
  flags.push({ code: "partner_plan", label: `Salaire de ${partner.name} : plan partagé (lecture seule)` });
  return parts;
}

function blankCategoryLines(categories: CategoryRow[], excluded: Set<string>): PlanParts {
  const G: Record<string, PlanLine["group"]> = { revenus: "revenus", fixes: "fixes", variables: "variables" }; const K: Record<string, string> = { revenus: "rev", fixes: "fix", variables: "var" };
  return { actuals: {}, schedules: {}, lines: categories.filter((c) => G[c.group] && !c.archived && !(c.group === "revenus" && excluded.has(c.name))).map((c) => ({
    key: `${K[c.group]}:cat:${c.name}`, group: G[c.group], label: c.name, ...(c.group === "variables" ? { pillar: (PILLARS_OK.has(c.pillar ?? "") ? c.pillar : null) as PlanLine["pillar"] } : {}),
    method: "run_rate" as const, phasing: { kind: c.group === "variables" ? "seasonal" as const : "even" as const }, source: { kind: "category" as const, id: c.name } })) };
}
const PILLARS_OK = new Set(["essentiel", "plaisir", "culture", "imprevu"]);

export function buildPlanInput(raw: PlanInputRaw): BuiltPlanInput | null {
  const asOf = asOfFor(raw.planYear, raw.today); if (!asOf) return null;
  const N = asOf.year; const H = Math.max(1, Math.min(10, raw.settings.horizon));
  const years = Array.from({ length: H }, (_, i) => N + 1 + i);
  const allYears = [N - 1, N, ...years];
  const flags: InputFlag[] = []; const drivers = [...raw.drivers]; const readOnly: LineKey[] = [];
  const parts: PlanParts[] = [];

  // Salaire (registre mensuel, strictement personnel)
  const excluded = new Set<string>();
  if (raw.ledgers) {
    // Catégories de salaire écartées des revenus saisis seulement si le registre a des mois de salaire : sinon les revenus
    // reçus (saisies) restent la base de l'atterrissage (jamais un salaire perdu faute de registre rempli)
    for (const l of [raw.ledgers.n1, raw.ledgers.n]) if ((l?.lines.length ?? 0) > 0) for (const c of l?.salaryCategories ?? []) excluded.add(c.category);
    parts.push(salaryInputs(raw.ledgers, asOf, PERSONS));
  } else flags.push({ code: "salary_unavailable", label: "Salaire mensuel illisible : lignes de salaire absentes" });

  // Projets (objectifs de type projet) : réel = dépenses étiquetées du projet seulement (la catégorie liée reste dans sa
  // ligne de catégorie : jamais deux fois)
  const plannedRows = (raw.planned ?? []).filter((p) => allYears.includes(p.year));
  const planned = plannedOneOffs(plannedRows);
  const totals = raw.entries && raw.balances ? computeMonthTotals(raw.entries, raw.balances) : [];
  const complete = new Set(totals.filter((t) => t.hasBalances).map((t) => monthKey(t.year, t.month)));
  if (raw.goals) {
    const spending: Record<string, { year: number; month: number; amount: number }[]> = {};
    for (const g of raw.goals) spending[g.row.id] = projectSpending(raw.entries ?? [], g.row).filter((s) => !s.auto);
    const byProject = Object.fromEntries(Object.entries(planned).filter(([k]) => k.startsWith("proj:goal:")));
    parts.push(projectInputs(raw.goals.map((g) => g.row), byProject, spending, asOf, complete));
  } else flags.push({ code: "goals_unavailable", label: "Objectifs indisponibles : projets absents" });

  // Réel par catégorie, charges fixes payées
  if (raw.entries && raw.balances) {
    const entries = withPlannedCategories(raw.entries, plannedRows, excluded, asOf);
    parts.push(actualsFromEntries({ entries, dayEntries: raw.days ?? [], balances: raw.balances, fixedCosts: raw.fixedCosts ?? [], categories: raw.categories ?? [], asOf,
      excludeRevenueCategories: Array.from(excluded) }));
    if (!raw.days) flags.push({ code: "days_unavailable", label: "Lignes datées indisponibles : charges fixes payées comptées dans leur catégorie" });
  } else flags.push({ code: "entries_unavailable", label: "Saisies indisponibles : réel inconnu" });

  // Charges fixes du planificateur (fréquence, échéance, fin de contrat)
  if (raw.fixedCosts) {
    const fl = fixedCostLines(raw.fixedCosts); const fs = fromFixedCosts(raw.fixedCosts, allYears);
    parts.push({ lines: fl, actuals: {}, schedules: Object.fromEntries(fl.map((l) => [l.key, fs[l.key] ?? []])) });
  } else flags.push({ code: "fixed_costs_unavailable", label: "Charges fixes indisponibles" });

  // Dépenses prévues des catégories (ponctuels, jamais moyennés)
  if (raw.planned) parts.push({ lines: [], actuals: {}, schedules: Object.fromEntries(Object.entries(planned).filter(([k]) => !k.startsWith("proj:goal:"))) });
  else flags.push({ code: "planned_unavailable", label: "Dépenses prévues indisponibles" });

  // Revenus de placements (dividendes nets)
  if (raw.dividends) parts.push(investmentIncomeInputs(raw.dividends, raw.rates, asOf));
  else flags.push({ code: "dividends_unavailable", label: "Dividendes indisponibles" });

  // Ménage : salaire planifié partagé
  const ledgerHasPartner = [raw.ledgers?.n1, raw.ledgers?.n].some((l) => l?.lines.some((x) => x.person === 1));
  if (raw.partner?.plan && !ledgerHasPartner) { parts.push(partnerParts(raw.partner, years, drivers, flags)); readOnly.push(PARTNER_LINE); }
  else if (raw.partner?.plan) flags.push({ code: "partner_in_ledger", label: `Salaire de ${raw.partner.name} : repris de votre registre (plan partagé ignoré)` });

  // Compte neuf (aucun mois terminé saisi sur N-1 et N) : ses catégories sont déjà des lignes, au montant inconnu, à écrire à la main.
  // Même clé que plus tard avec des saisies : ce qui a été écrit suit la ligne.
  // Compte à deux : pareil pour les revenus de la personne qui commence.
  const inRange = (raw.entries ?? []).filter((e) => e.year === N - 1 || (e.year === N && e.month <= asOf.month));
  const ownerOf = new Map((raw.categories ?? []).filter((c) => c.group === "revenus" && c.ownerId).map((c) => [c.name, c.ownerId!])); const started = new Set(inRange.filter((e) => e.group === "revenus" && e.amount !== 0).map((e) => ownerOf.get(e.category)));
  const newcomers = (raw.categories ?? []).filter((c) => c.group === "revenus" && c.ownerId && !started.has(c.ownerId));
  if (raw.entries && !inRange.some((e) => ["revenus", "fixes", "variables"].includes(e.group))) parts.push(blankCategoryLines(raw.categories ?? [], excluded));
  else if (raw.entries && newcomers.length) { const have = new Set(parts.flatMap((p) => p.lines.map((l) => l.key))); const b = blankCategoryLines(newcomers, excluded); parts.push({ ...b, lines: b.lines.filter((l) => !have.has(l.key)) }); }

  // Une seule ligne par nom (charge fixe + catégorie de même nom, etc.)
  const merged = mergeSameName(mergeParts(...parts));
  // Dépenses d'un projet clôturé ou archivé (réel N-1 / N) : gardées dans une ligne de projet (sinon elles sortiraient des totaux)
  for (const k of Object.keys(merged.actuals)) if (k.startsWith("proj:goal:") && !merged.lines.some((l) => l.key === k)) {
    const id = k.slice("proj:goal:".length); const g = raw.goals?.find((x) => x.row.id === id);
    merged.lines.push({ key: k, group: "projets", label: g?.row.name ?? "Projet", method: "schedule", phasing: { kind: "schedule" }, source: { kind: "project", id } });
  }
  if (raw.bothSince) for (const [k, months] of Object.entries(merged.actuals)) if (k.startsWith("fix:") || k.startsWith("var:")) merged.actuals[k] = months.map((a) => (monthKey(a.year, a.month) < raw.bothSince! ? { ...a, partial: true } : a));
  const schedules: Record<LineKey, ScheduleItem[]> = {};
  const keys = new Set(merged.lines.map((l) => l.key));
  for (const [k, v] of Object.entries(merged.schedules)) if (keys.has(k)) schedules[k] = v;

  // Impôt (régularisation de l'année précédente) — seulement s'il y a un salaire ou un résultat fiscal connu
  const hasSalary = merged.lines.some((l) => l.source.kind === "salary");
  const taxKnown = Object.values(raw.taxResults).some((t) => t.value != null);
  let lines = merged.lines;
  if (hasSalary || taxKnown) {
    lines = [...lines, { key: TAX_LINE, group: "fixes", label: "Impôt (régularisation)", method: "schedule", phasing: { kind: "even" }, source: { kind: "tax", id: "ipp" } }];
    for (const y of years) {
      if (drivers.some((d) => d.type === "tax" && d.year === y && (d.target == null || d.target === TAX_LINE))) continue;
      const t = raw.taxResults[y - 1];
      if (t?.value != null) drivers.push({ type: "tax", year: y, value: t.value, target: TAX_LINE, source: { label: `Fiscalité · revenus ${y - 1}`, date: t.date ?? `${raw.today.year}-${String(raw.today.month).padStart(2, "0")}-01` } });
    }
    if (raw.taxResults[N]?.value == null) flags.push({ code: "tax_unknown", label: `Résultat fiscal ${N} inconnu (Fiscalité)` });
  }
  // Lignes ajoutées à la main (années futures) : reprises de la version enregistrée
  // Une ligne de même nom existe depuis (saisies, charge fixe) : elle prend la suite, avec les montants écrits à la main.
  const fam = (g: string) => (g === "revenus" ? "rev" : g === "projets" ? "proj" : "charge");
  for (const l of raw.version?.lines ?? []) if (l.key.startsWith("man:") && l.label && l.group && !lines.some((x) => x.key === l.key)) {
    const twin = lines.find((x) => !x.key.startsWith("man:") && fam(x.group) === fam(l.group!) && sameNameKey(x.label) === sameNameKey(l.label!) && !readOnly.includes(x.key));
    if (twin) { merged.alias[l.key] = twin.key; continue; }
    lines.push({ key: l.key, group: l.group, label: l.label, ...(l.person ? { person: l.person } : {}), method: "manual", phasing: { kind: "even" }, source: { kind: "manual" } });
  }
  lines = pillarParents(lines);
  const lineKeys = new Set(lines.map((l) => l.key));

  // Version enregistrée : méthodes, répartitions, modifications
  const overrides: Override[] = [];
  if (raw.version) {
    // Ancienne clé d'une ligne depuis fusionnée par nom → clé gardée
    const vlines = raw.version.lines.map((l) => ({ ...l, key: merged.alias[l.key] ?? l.key })).filter((l, i, a) => a.findIndex((x) => x.key === l.key) === i);
    const saved = new Map(vlines.map((l) => [l.key, l]));
    lines = lines.map((l) => { const s = saved.get(l.key); return s ? { ...l, method: s.methodOverridden ? s.method : l.method, methodOverridden: !!s.methodOverridden || l.methodOverridden, phasing: s.phasing ?? l.phasing } : l; });
    for (const l of vlines) {
      if (!lineKeys.has(l.key) || readOnly.includes(l.key)) continue;
      for (const c of l.cells) if (c.overridden && c.userValue != null && (c.year === N || years.includes(c.year))) // N : réel écrit à la main
        overrides.push({ line: l.key, year: c.year, value: c.userValue, note: c.note ?? null, baseRefAtOverride: c.baseRefAtOverride ?? null });
    }
  }

  const goals: PlanGoal[] = (raw.goals ?? []).filter((g) => !g.row.archived && g.row.status !== "closed").map((g) => ({
    id: g.row.id, name: g.row.name, priority: g.row.priority, type: g.row.type, target: g.target, current: g.current,
    targetYear: g.row.targetDate ? Number(g.row.targetDate.slice(0, 4)) : null, lineKey: g.row.type === "project" && lineKeys.has(`proj:goal:${g.row.id}`) ? `proj:goal:${g.row.id}` : null,
  }));
  if (raw.reserveNow == null) flags.push({ code: "reserve_unknown", label: "Réserve actuelle inconnue (aucun solde de fin de mois)" });
  if (!raw.debts) flags.push({ code: "debts_unavailable", label: "Dettes indisponibles : remboursement anticipé ignoré" });

  const input: PlanInput = {
    asOf, settings: raw.settings, lines, actuals: merged.actuals, schedules, drivers, events: raw.events, overrides,
    allocation: { reserveNow: raw.reserveNow, pensionTaxEfficient: raw.pension ? { [raw.pension.year]: raw.pension.value } : null, debts: raw.debts ?? [] },
    goals, assumptions: { assets: raw.assumptions.assets, inflationPct: raw.assumptions.inflationPct, portfolio: raw.portfolio }, monteCarlo: raw.monteCarlo ?? null,
  };
  return { input, flags, readOnly, baseYear: N, alias: merged.alias };
}
