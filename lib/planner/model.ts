// Planificateur du mois (Saisie et Plan > Ce mois) — modèle pur, testé.
// Une seule liste de « postes » par mois, rangés en groupes, et les mêmes postes placés sur les jours.
// Les totaux affichés viennent TOUS de computeCalendarMonth (lib/calendar/month.ts) : ce module ne fait que
// ranger et étiqueter ; les sous-totaux de la vue Liste sont construits pour égaler la barre de synthèse.
import type { CalendarMonth, DayEntry, MonthLine } from "@/lib/calendar/month";
import { sameNameKey } from "@/lib/fplan/adapters";
import { r2 } from "@/lib/num";

export type PlannedRow = { id: string; year: number; month: number; date: string | null; name: string; group: string; category: string; amount: number; projectId?: string | null; paidEntryId?: string | null; pending?: boolean };
export type Contribution = { id: string; goalId: string; year: number; month: number; amount: number; source: string };
export type PlannerGoal = { id: string; name: string; monthlyPlanned: number | null; contributionDay?: number | null; contributionOverrides?: Record<string, { day?: number; unscheduled?: boolean }> | null; archived?: boolean; status?: string };

export type Kind = "fixed" | "planned" | "entry" | "category" | "info";
export type Section = "revenus" | "fixes" | "planifiees" | "a_planifier" | "variables";
export type Status = "planned" | "paid" | "unscheduled";
export type Item = {
  key: string; kind: Kind; section: Section; name: string; category: string; group: "revenus" | "fixes" | "variables" | "epargne";
  amount: number; paidAmount: number | null; date: string | null; status: Status; overdue: boolean;
  recurring: boolean;          // charge fixe : déplacer demande « ce mois ou les suivants »
  draggable: boolean;          // peut être déplacé vers un jour (ou ramené dans la liste)
  editableAmount: boolean;
  /** montant habituel, pas encore reçu ni saisi (estimation, comptée à part du montant saisi) */ usual?: number;
  /** même montant saisi deux fois : sans date dans les totaux du mois et payé dans le calendrier */ double?: number;
  ref: { fixedCostId?: string; plannedId?: string; entryId?: string | null };
};

export const SECTION_LABEL: Record<Section, string> = { revenus: "Revenus", fixes: "Charges fixes", planifiees: "Dépenses planifiées", a_planifier: "À planifier", variables: "Dépenses variables" };
export const SECTIONS: Section[] = ["revenus", "fixes", "planifiees", "a_planifier", "variables"];

const pad = (n: number) => String(n).padStart(2, "0");

export function buildPlanner(input: { year: number; month: number; cal: CalendarMonth; days: DayEntry[]; lines: MonthLine[]; planned: PlannedRow[]; contributions: Contribution[];
  goals: PlannerGoal[]; categories: { name: string; group: string; archived?: boolean }[]; today: string }) {
  const { cal, today } = input;
  const items: Item[] = [];
  const entryIds = new Set(input.days.map((d) => d.id));
  const paidByPlanned = new Set(input.planned.filter((p) => p.paidEntryId && entryIds.has(p.paidEntryId)).map((p) => p.paidEntryId!));

  // Charges fixes (occurrences du mois) ; leur paiement peut être une ligne datée ou le total sans date de leur catégorie
  const paysFixed = new Set(cal.occurrences.map((o) => o.entryId).filter((x): x is string => !!x));
  for (const o of cal.occurrences) {
    const e = o.entryId ? input.days.find((d) => d.id === o.entryId) : null;
    const date = o.unscheduled && !o.paid ? null : (e?.date ?? o.date);
    items.push({ key: `fc:${o.fixedCostId}`, kind: "fixed", section: date ? "fixes" : "a_planifier", name: o.name, category: o.category, group: "fixes",
      amount: o.amount, paidAmount: e ? e.amount : o.covered > 0 ? o.covered : null, date, status: o.paid ? "paid" : date ? "planned" : "unscheduled", overdue: !o.paid && !!date && date < today,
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
  // L'épargne n'est pas un poste à planifier : elle se mesure (soldes de fin de mois + investi net − soldes du mois précédent)
  // et se compare à l'épargne visée (voir lib/plan/savingsStatus.ts). Les versements déjà enregistrés restent comptés dans les objectifs.
  // Dépenses et rentrées réelles qui ne sont pas le paiement d'un poste ci-dessus
  for (const d of input.days) {
    if (d.fixedCostId || paysFixed.has(d.id) || paidByPlanned.has(d.id)) continue;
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
  const usualOf = (g: string, c: string) => cal.usual.find((u) => u.group === g && u.category === c)?.amount;
  const catsOf = (g: string) => Array.from(new Set([...input.categories.filter((c) => c.group === g && !c.archived).map((c) => c.name), ...input.lines.filter((l) => l.group === g).map((l) => l.category), ...cal.usual.filter((u) => u.group === g).map((u) => u.category)]));
  const incomeRows: Item[] = catsOf("revenus").map((c) => { const v = lineSum("revenus", c); const u = usualOf("revenus", c); return { key: `cat:revenus:${c}`, kind: "category", section: "revenus", name: c, category: c, group: "revenus",
    amount: v, paidAmount: v, date: null, status: v > 0 && u == null ? "paid" : "planned", overdue: false, recurring: false, draggable: true, editableAmount: false, ...(u != null ? { usual: u } : {}), ref: {} }; });
  // Charges fixes par catégorie : ce qui n'est pas déjà montré par une charge planifiée ou une dépense prévue
  const shownFixed = new Map<string, number>(); const own = new Set<string>(); const paidLinked = new Map<string, number>();
  for (const it of items) if (it.group === "fixes" && it.kind !== "entry") { own.add(it.category); shownFixed.set(it.category, (shownFixed.get(it.category) ?? 0) + (it.paidAmount ?? 0)); if (it.kind === "fixed" && it.ref.entryId) paidLinked.set(it.category, (paidLinked.get(it.category) ?? 0) + (it.paidAmount ?? 0)); }
  const fixedRows: Item[] = catsOf("fixes").flatMap((c) => {
    const v = r2(lineSum("fixes", c) - (shownFixed.get(c) ?? 0)); const u = usualOf("fixes", c); if (own.has(c) && v < 0.005) return [];
    const undated = r2(cal.undated.filter((x) => x.group === "fixes" && x.category === c).reduce((a, x) => a + x.amount, 0)); const twice = paidLinked.has(c) && Math.abs(undated - paidLinked.get(c)!) < 0.005;
    return [{ key: `cat:fixes:${c}`, kind: "category" as const, section: "fixes" as const, name: c, category: c, group: "fixes" as const, amount: v, paidAmount: v, date: null, status: v > 0 ? "paid" as const : "planned" as const, overdue: false, recurring: false, draggable: true, editableAmount: false,
      ...(u != null ? { usual: u } : {}), ...(twice ? { double: undated } : {}), ref: {} }];
  });

  const panel: Record<Section, Item[]> = { revenus: [], fixes: [], planifiees: [], a_planifier: [], variables: [] };
  for (const it of items) if (it.kind !== "entry") panel[it.section].push(it);
  panel.revenus.push(...incomeRows.filter((r) => r.amount > 0 || r.usual != null || !panel.revenus.some((x) => x.category === r.category && x.kind === "planned")));
  panel.fixes.push(...fixedRows);
  panel.variables.push(...categoryRows);
  // Revenus que vous avez indiqués, pas encore attribués à une catégorie
  const t = cal.totals; const rest = incomeRest(cal);
  if (rest > 0.004) panel.revenus.push({ key: "rev-attendu", kind: "info", section: "revenus", name: "Attendus", category: "", group: "revenus", amount: rest, paidAmount: null, date: null, status: "planned", overdue: false, recurring: false, draggable: false, editableAmount: false, ref: {} });
  // Totaux des sections : les chiffres de la synthèse (« À planifier » : ce qui n'a pas de date ce mois-ci, retiré des charges fixes)
  const due = (it: Item) => (it.status === "paid" ? 0 : it.amount - (it.paidAmount ?? 0)); const sum = (l: Item[]) => r2(l.reduce((a, it) => a + due(it), 0));
  const unscheduled = panel.a_planifier.filter((i) => i.group !== "revenus");
  const totals: Record<Section, number | null> = { revenus: t.income, fixes: !t.fixedKnown ? null : r2(t.fixed - sum(unscheduled.filter((i) => i.kind === "fixed"))), planifiees: sum(panel.planifiees), a_planifier: sum(unscheduled), variables: t.variables };
  for (const s of SECTIONS) panel[s].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.name.localeCompare(b.name, "fr"));

  // Prochains 7 jours : ce qui reste à payer
  const end = addDays(today, 6);
  const upcoming = items.filter((i) => i.date && i.status !== "paid" && i.date >= today && i.date <= end).sort((a, b) => a.date!.localeCompare(b.date!));
  const overdue = items.filter((i) => i.overdue);

  return { items, byDay, panel, totals, upcoming, overdue, list: listView(cal, items, categoryRows, incomeRows, fixedRows) };
}
/** Revenus de la synthèse qui ne viennent ni d'un montant reçu, ni d'une rentrée prévue, ni d'un montant habituel. */
const incomeRest = (cal: CalendarMonth) => (cal.totals.income == null || cal.totals.incomeSource === "reçu" ? 0 : r2(cal.totals.income - cal.totals.incomeReceived - cal.totals.incomePlanned - cal.usual.filter((u) => u.group === "revenus").reduce((a, u) => a + u.amount, 0)));

/** Postes de même intitulé (le loyer de l'un et de l'autre, deux assurances) : une ligne au montant total, les paiements dessous. */
export type NameGroup<T> = { key: string; name: string; items: T[] };
export function byName<T extends { key: string; name: string }>(items: T[]): NameGroup<T>[] {
  const out = new Map<string, NameGroup<T>>();
  for (const it of items) { const k = sameNameKey(it.name); const g = out.get(k); if (g) g.items.push(it); else out.set(k, { key: `nom:${k}`, name: it.name, items: [it] }); }
  return Array.from(out.values());
}
/** Montant affiché d'un poste : payé s'il l'est, sinon prévu (habituel compris). */
export const shownAmount = (i: Item) => (i.kind === "category" ? i.amount + (i.usual ?? 0) : i.paidAmount ?? i.amount);

export function addDays(iso: string, n: number) { const [y, m, d] = iso.split("-").map(Number); const t = new Date(y, m - 1, d + n); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; }

export type ListRow = { key: string; name: string; date: string | null; planned: number | null; paid: number | null; diff: number | null; status: Status | "info"; item?: Item; filter: Filter[] };
export type ListGroup = { id: "revenus" | "fixes" | "variables" | "epargne" | "planifiees"; label: string; rows: ListRow[]; subtotal: number | null; subtotalLabel: string; count: number };
export type Filter = "tout" | "fixes" | "variables" | "projets" | "non_planifies" | "non_payes";
export const FILTERS: { id: Filter; label: string }[] = [
  { id: "tout", label: "Tout" }, { id: "fixes", label: "Fixes" }, { id: "variables", label: "Variables" }, { id: "projets", label: "Projets" }, { id: "non_planifies", label: "Non planifiés" }, { id: "non_payes", label: "Non payés" }];

/** Vue Liste : chaque groupe a un sous-total égal au chiffre correspondant de la barre de synthèse ; le total = reste à dépenser. */
function listView(cal: CalendarMonth, items: Item[], categoryRows: Item[], incomeRows: Item[], fixedRows: Item[]) {
  const t = cal.totals;
  const tags = (it: Item): Filter[] => {
    const f: Filter[] = ["tout"];
    if (it.group === "fixes") f.push("fixes"); if (it.group === "variables") f.push("variables");
    if (it.kind === "planned") f.push("projets");
    if (!it.date && it.kind !== "category") f.push("non_planifies");
    if (it.status !== "paid") f.push("non_payes");
    return f;
  };
  const row = (it: Item): ListRow => ({ key: it.key, name: it.name, date: it.date, planned: it.kind === "category" ? it.usual ?? null : it.kind === "entry" ? null : it.amount, paid: it.paidAmount,
    diff: it.kind === "entry" || it.kind === "category" || it.paidAmount == null ? null : r2(it.paidAmount - it.amount), status: it.status, item: it, filter: tags(it) });
  const info = (key: string, name: string, paid: number | null, planned: number | null = null): ListRow => ({ key, name, date: null, planned, paid, diff: null, status: "info", filter: ["tout"] });

  // Revenus : reçus par catégorie (+ attendus non encore reçus) = « Revenus » de la synthèse
  const rev: ListRow[] = [...incomeRows.map(row), ...items.filter((i) => i.kind === "planned" && i.group === "revenus" && i.status !== "paid").map(row)];
  const rest = incomeRest(cal); if (rest > 0.004) rev.push(info("rev-attendu", "Attendus, pas encore reçus", null, rest));
  // Charges fixes : planifiées + par catégorie + dépenses prévues payées rangées en charges fixes = « Charges fixes »
  const fx = [...items.filter((i) => i.kind === "fixed"), ...fixedRows].map(row);
  const fixedShown = r2(fx.reduce((a, r) => a + (r.paid ?? 0), 0));
  if (t.fixedPaid - fixedShown > 0.004) fx.push(info("fx-autres", "Autres charges fixes saisies", r2(t.fixedPaid - fixedShown)));
  // Variables : par catégorie = « Dépenses variables »
  const vr = categoryRows.map(row);
  // Épargne prévue : aucun versement d'objectif n'est un poste du planificateur ; seul l'objectif d'épargne du mois
  // (s'il est connu) apparaît
  const ep: ListRow[] = [];
  if (t.savingsGoal != null && Math.abs(t.savingsGoal) > 0.004) ep.push(info("ep-ecart", t.savingsGoalSource === "plan" ? "Épargne visée (plan)" : "Épargne visée", null, r2(t.savingsGoal)));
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
