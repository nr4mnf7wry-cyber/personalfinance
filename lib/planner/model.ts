// Planificateur du mois (Saisie et Plan > Ce mois) — modèle pur, testé.
// Une seule liste de « postes » par mois, rangés en groupes, et les mêmes postes placés sur les jours.
// Les totaux affichés viennent TOUS de computeCalendarMonth (lib/calendar/month.ts) : ce module ne fait que
// ranger et étiqueter ; les sous-totaux de la vue Liste sont construits pour égaler la barre de synthèse.
import { ym } from "@/lib/calendar/fixedCosts";
import type { CalendarMonth, DayEntry, MonthLine } from "@/lib/calendar/month";

export type PlannedRow = { id: string; year: number; month: number; date: string | null; name: string; group: string; category: string; amount: number; projectId?: string | null; paidEntryId?: string | null; pending?: boolean };
export type Contribution = { id: string; goalId: string; year: number; month: number; amount: number; source: string };
export type PlannerGoal = { id: string; name: string; monthlyPlanned: number | null; contributionDay?: number | null; contributionOverrides?: Record<string, { day?: number; unscheduled?: boolean }> | null; archived?: boolean; status?: string };

export type Kind = "fixed" | "planned" | "goal" | "entry" | "category";
export type Section = "revenus" | "fixes" | "planifiees" | "a_planifier" | "variables";
export type Status = "planned" | "paid" | "unscheduled";
export type Item = {
  key: string; kind: Kind; section: Section; name: string; category: string; group: "revenus" | "fixes" | "variables" | "epargne";
  amount: number; paidAmount: number | null; date: string | null; status: Status; overdue: boolean;
  recurring: boolean;          // charge fixe / versement d'objectif : déplacer demande « ce mois ou les suivants »
  draggable: boolean;          // peut être déplacé vers un jour (ou ramené dans la liste)
  editableAmount: boolean;
  ref: { fixedCostId?: string; plannedId?: string; goalId?: string; entryId?: string | null; contributionIds?: string[] };
};

export const SECTION_LABEL: Record<Section, string> = { revenus: "Revenus", fixes: "Charges fixes", planifiees: "Dépenses planifiées", a_planifier: "À planifier", variables: "Dépenses variables" };
export const SECTIONS: Section[] = ["revenus", "fixes", "planifiees", "a_planifier", "variables"];

const r2 = (x: number) => Math.round(x * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();

/** Date du versement d'un objectif ce mois-ci (null = à planifier). Jamais de jour par défaut. */
export function goalDate(g: PlannerGoal, y: number, m: number): string | null {
  const o = g.contributionOverrides?.[ym(y, m)];
  if (o?.unscheduled) return null;
  const day = o?.day ?? g.contributionDay ?? null;
  return day == null ? null : `${ym(y, m)}-${pad(Math.min(day, daysIn(y, m)))}`;
}

export function buildPlanner(input: { year: number; month: number; cal: CalendarMonth; days: DayEntry[]; lines: MonthLine[]; planned: PlannedRow[]; contributions: Contribution[];
  goals: PlannerGoal[]; categories: { name: string; group: string; archived?: boolean }[]; today: string }) {
  const { year, month, cal, today } = input;
  const items: Item[] = [];
  const entryIds = new Set(input.days.map((d) => d.id));
  const paidByPlanned = new Set(input.planned.filter((p) => p.paidEntryId && entryIds.has(p.paidEntryId)).map((p) => p.paidEntryId!));

  // Charges fixes (occurrences du mois)
  for (const o of cal.occurrences) {
    const e = o.entryId ? input.days.find((d) => d.id === o.entryId) : null;
    const date = o.unscheduled && !o.paid ? null : (e?.date ?? o.date);
    items.push({ key: `fc:${o.fixedCostId}`, kind: "fixed", section: date ? "fixes" : "a_planifier", name: o.name, category: o.category, group: "fixes",
      amount: o.amount, paidAmount: e ? e.amount : null, date, status: o.paid ? "paid" : date ? "planned" : "unscheduled", overdue: !o.paid && !!date && date < today,
      recurring: true, draggable: !o.paid, editableAmount: true, ref: { fixedCostId: o.fixedCostId, entryId: o.entryId } });
  }
  // Dépenses (ou rentrées) prévues
  for (const p of input.planned) {
    const paid = !!p.paidEntryId && entryIds.has(p.paidEntryId);
    const e = paid ? input.days.find((d) => d.id === p.paidEntryId) : null;
    const date = e?.date ?? p.date;
    const group = (p.group === "revenus" ? "revenus" : p.group === "fixes" ? "fixes" : "variables") as Item["group"];
    items.push({ key: `pi:${p.id}`, kind: "planned", section: !date ? "a_planifier" : group === "revenus" ? "revenus" : "planifiees", name: p.name, category: p.category, group,
      amount: p.amount, paidAmount: e ? e.amount : null, date, status: paid ? "paid" : date ? "planned" : "unscheduled", overdue: !paid && !!date && date < today,
      recurring: false, draggable: !paid, editableAmount: true, ref: { plannedId: p.id, entryId: paid ? p.paidEntryId : null } });
  }
  // Versements des objectifs (épargne prévue)
  for (const g of input.goals) {
    if (g.archived || g.status === "closed" || !(g.monthlyPlanned && g.monthlyPlanned > 0)) continue;
    const cs = input.contributions.filter((c) => c.goalId === g.id && c.year === year && c.month === month && c.source === "plan");
    const paid = cs.length > 0; const date = goalDate(g, year, month);
    items.push({ key: `goal:${g.id}`, kind: "goal", section: date ? "planifiees" : "a_planifier", name: `Épargne → ${g.name}`, category: g.name, group: "epargne",
      amount: g.monthlyPlanned, paidAmount: paid ? r2(cs.reduce((a, c) => a + c.amount, 0)) : null, date, status: paid ? "paid" : date ? "planned" : "unscheduled",
      overdue: !paid && !!date && date < today, recurring: true, draggable: !paid, editableAmount: false, ref: { goalId: g.id, contributionIds: cs.map((c) => c.id) } });
  }
  // Dépenses et rentrées réelles qui ne sont pas le paiement d'un poste ci-dessus
  for (const d of input.days) {
    if (d.fixedCostId || paidByPlanned.has(d.id)) continue;
    const group = (d.group === "revenus" ? "revenus" : d.group === "fixes" ? "fixes" : "variables") as Item["group"];
    items.push({ key: `en:${d.id}`, kind: "entry", section: group === "revenus" ? "revenus" : group === "fixes" ? "fixes" : "variables", name: d.note ? `${d.category} · ${d.note}` : d.category,
      category: d.category, group, amount: d.amount, paidAmount: d.amount, date: d.date, status: "paid", overdue: false, recurring: false, draggable: !d.pending, editableAmount: !d.pending,
      ref: { entryId: d.id } });
  }

  const byDay = new Map<string, Item[]>();
  for (const it of items) if (it.date) { const l = byDay.get(it.date) ?? []; l.push(it); byDay.set(it.date, l); }
  const order = (a: Item, b: Item) => (a.status === b.status ? 0 : a.status === "paid" ? 1 : -1) || a.name.localeCompare(b.name, "fr");
  byDay.forEach((l) => l.sort(order));

  // Colonne « Postes » : les dépenses réelles variables y sont regroupées par catégorie (toutes visibles, même à 0)
  const lineSum = (g: string, c: string) => r2(input.lines.filter((l) => l.group === g && l.category === c).reduce((a, l) => a + l.amount, 0) + input.days.filter((d) => d.pending && d.group === g && d.category === c).reduce((a, d) => a + d.amount, 0));
  const varCats = Array.from(new Set([...input.categories.filter((c) => c.group === "variables" && !c.archived).map((c) => c.name), ...input.lines.filter((l) => l.group === "variables").map((l) => l.category)]));
  const categoryRows: Item[] = varCats.map((c) => { const v = lineSum("variables", c); return { key: `cat:${c}`, kind: "category", section: "variables", name: c, category: c, group: "variables",
    amount: v, paidAmount: v, date: null, status: v > 0 ? "paid" : "planned", overdue: false, recurring: false, draggable: true, editableAmount: false, ref: {} }; });
  const incomeCats = Array.from(new Set([...input.categories.filter((c) => c.group === "revenus" && !c.archived).map((c) => c.name), ...input.lines.filter((l) => l.group === "revenus").map((l) => l.category)]));
  const incomeRows: Item[] = incomeCats.map((c) => { const v = lineSum("revenus", c); return { key: `cat:revenus:${c}`, kind: "category", section: "revenus", name: c, category: c, group: "revenus",
    amount: v, paidAmount: v, date: null, status: v > 0 ? "paid" : "planned", overdue: false, recurring: false, draggable: true, editableAmount: false, ref: {} }; });

  const panel: Record<Section, Item[]> = { revenus: [], fixes: [], planifiees: [], a_planifier: [], variables: [] };
  for (const it of items) if (it.kind !== "entry") panel[it.section].push(it);
  panel.revenus.push(...incomeRows.filter((r) => !panel.revenus.some((x) => x.category === r.category && x.kind === "planned")));
  panel.variables.push(...categoryRows);
  for (const s of SECTIONS) panel[s].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.name.localeCompare(b.name, "fr"));

  // Prochains 7 jours : ce qui reste à payer
  const end = addDays(today, 6);
  const upcoming = items.filter((i) => i.date && i.status !== "paid" && i.date >= today && i.date <= end).sort((a, b) => a.date!.localeCompare(b.date!));
  const overdue = items.filter((i) => i.overdue);

  return { items, byDay, panel, upcoming, overdue, list: listView(cal, items, categoryRows, incomeRows) };
}

export function addDays(iso: string, n: number) { const [y, m, d] = iso.split("-").map(Number); const t = new Date(y, m - 1, d + n); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; }

export type ListRow = { key: string; name: string; date: string | null; planned: number | null; paid: number | null; diff: number | null; status: Status | "info"; item?: Item; filter: Filter[] };
export type ListGroup = { id: "revenus" | "fixes" | "variables" | "epargne" | "planifiees"; label: string; rows: ListRow[]; subtotal: number | null; subtotalLabel: string; count: number };
export type Filter = "tout" | "fixes" | "variables" | "projets" | "non_planifies" | "non_payes";
export const FILTERS: { id: Filter; label: string }[] = [
  { id: "tout", label: "Tout" }, { id: "fixes", label: "Fixes" }, { id: "variables", label: "Variables" }, { id: "projets", label: "Projets" }, { id: "non_planifies", label: "Non planifiés" }, { id: "non_payes", label: "Non payés" }];

/** Vue Liste : chaque groupe a un sous-total égal au chiffre correspondant de la barre de synthèse ; le total = reste à dépenser. */
export function listView(cal: CalendarMonth, items: Item[], categoryRows: Item[], incomeRows: Item[]) {
  const t = cal.totals;
  const tags = (it: Item): Filter[] => {
    const f: Filter[] = ["tout"];
    if (it.group === "fixes") f.push("fixes"); if (it.group === "variables") f.push("variables");
    if (it.kind === "goal" || it.kind === "planned") f.push("projets");
    if (!it.date && it.kind !== "category") f.push("non_planifies");
    if (it.status !== "paid") f.push("non_payes");
    return f;
  };
  const row = (it: Item): ListRow => ({ key: it.key, name: it.name, date: it.date, planned: it.kind === "entry" || it.kind === "category" ? null : it.amount, paid: it.paidAmount,
    diff: it.kind === "entry" || it.kind === "category" || it.paidAmount == null ? null : r2(it.paidAmount - it.amount), status: it.status, item: it, filter: tags(it) });
  const info = (key: string, name: string, paid: number | null, planned: number | null = null): ListRow => ({ key, name, date: null, planned, paid, diff: null, status: "info", filter: ["tout"] });

  // Revenus : reçus par catégorie (+ attendus non encore reçus) = « Revenus » de la synthèse
  const rev: ListRow[] = [...incomeRows.map(row), ...items.filter((i) => i.kind === "planned" && i.group === "revenus").map(row)];
  if (t.income != null && t.income - t.incomeReceived > 0.004) rev.push(info("rev-attendu", "Attendus, pas encore reçus", null, r2(t.income - t.incomeReceived)));
  // Charges fixes : occurrences + autres charges fixes saisies = « Charges fixes »
  const fx = items.filter((i) => i.kind === "fixed").map(row);
  const fixedPaidOcc = r2(items.filter((i) => i.kind === "fixed" && i.paidAmount != null).reduce((a, i) => a + (i.paidAmount ?? 0), 0));
  if (t.fixedPaid - fixedPaidOcc > 0.004) fx.push(info("fx-autres", "Autres charges fixes saisies", r2(t.fixedPaid - fixedPaidOcc)));
  // Variables : par catégorie = « Dépenses variables »
  const vr = categoryRows.map(row);
  // Épargne prévue : versements des objectifs ; écart si un objectif d'épargne a été confirmé pour le mois
  const ep = items.filter((i) => i.kind === "goal").map(row);
  const goalsSum = r2(items.filter((i) => i.kind === "goal").reduce((a, i) => a + i.amount, 0));
  if (t.savingsGoal != null && Math.abs(t.savingsGoal - goalsSum) > 0.004) ep.push(info("ep-ecart", t.savingsGoalSource === "confirmé" ? "Objectif d'épargne confirmé (écart)" : "Écart", null, r2(t.savingsGoal - goalsSum)));
  // Dépenses planifiées (hors revenus) : seules les non payées entrent dans la synthèse (payées = déjà dans leur catégorie)
  const pl = items.filter((i) => i.kind === "planned" && i.group !== "revenus").map(row);

  const groups: ListGroup[] = [
    { id: "revenus", label: "Revenus", rows: rev, subtotal: t.income, subtotalLabel: "Revenus", count: rev.length },
    { id: "fixes", label: "Charges fixes", rows: fx, subtotal: t.fixed, subtotalLabel: "Charges fixes (payées + prévues)", count: fx.length },
    { id: "planifiees", label: "Dépenses planifiées", rows: pl, subtotal: t.plannedScheduled, subtotalLabel: "Planifiées non payées", count: pl.length },
    { id: "variables", label: "Dépenses variables", rows: vr, subtotal: t.variables, subtotalLabel: "Dépenses variables", count: vr.length },
    { id: "epargne", label: "Épargne prévue", rows: ep, subtotal: t.savingsGoal, subtotalLabel: "Épargne prévue", count: ep.length },
  ];
  return { groups, total: t.reste };
}

/** Dernier montant saisi pour une catégorie (le plus récent par date) : repris quand on glisse la catégorie sur un jour.
 *  null si aucune dépense de cette catégorie n'est connue — jamais 0. */
export function lastAmountFor(days: { date: string; category: string; group: string; amount: number; pending?: boolean }[], category: string, group: string): number | null {
  let best: { date: string; amount: number } | null = null;
  for (const d of days) {
    if (d.pending || d.category !== category || d.group !== group || !(d.amount > 0)) continue;
    if (!best || d.date >= best.date) best = { date: d.date, amount: d.amount };
  }
  return best ? best.amount : null;
}
