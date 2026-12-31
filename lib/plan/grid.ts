// Plan › Plan annuel — aides pures de la grille (testées : tests/plan-C.test.ts).
//  • Saisie d'une cellule (« 1 250 », « +3% », « ×1,02 », « =ref », « =n-1 », vide = revenir à la référence) → modifications.
//  • Actions groupées sur des lignes choisies : « +x % », « = référence », « = N-1 ».
//  • Lignes visibles (groupes, sous-totaux, sous-lignes repliables), colonnes, valeurs et écarts d'une cellule.
//  • Version à enregistrer (lignes + cellules N…N+X + contrôles) à partir du résultat du calcul.
//  Aucun calcul financier ici : les chiffres viennent de computePlan (lib/fplan) ; ce module ne fait que les lire.
import type { LineResult, PlanInput, PlanResult } from "@/lib/fplan/computePlan";
import { isParseError, parseCellInput } from "@/lib/fplan/parseCellInput";
import { isMemo } from "@/lib/fplan/reference";
import type { Group, LineKey, Override, PlanLine } from "@/lib/fplan/types";
import type { CheckItem, NewVersion, SavedLine } from "@/lib/hooks/usePlanData";
import { r2 } from "@/lib/num";

export const GROUP_LABEL: Record<Group, string> = { revenus: "Revenus", fixes: "Charges fixes", variables: "Charges variables", projets: "Projets" };
export const GROUP_ORDER: Group[] = ["revenus", "fixes", "variables", "projets"];
const same = (a: number | null, b: number | null) => (a == null || b == null ? a === b : Math.abs(a - b) < 0.005);

// ---------- Saisie ----------
export type CellTarget = { line: LineKey; year: number; ref: number | null; nMinus1: number | null };
/** Modification d'une cellule. Valeur égale à la référence ou saisie vide → modification retirée (retour à la référence). */
export function setOverride(overrides: Override[], t: CellTarget, value: number | null, note?: string | null): Override[] {
  const rest = overrides.filter((o) => !(o.line === t.line && o.year === t.year));
  if (value == null || (same(value, t.ref) && !note)) return rest;
  const prev = overrides.find((o) => o.line === t.line && o.year === t.year);
  return [...rest, { line: t.line, year: t.year, value: r2(value), note: note === undefined ? prev?.note ?? null : note || null, baseRefAtOverride: t.ref }];
}
/** Saisie texte d'une cellule → nouvelles modifications, ou message d'erreur (rien n'est modifié). */
export function applyCellInput(overrides: Override[], t: CellTarget, text: string): { overrides: Override[] } | { error: string } {
  const v = parseCellInput(text, t.ref, t.nMinus1);
  if (isParseError(v)) return { error: v.error };
  return { overrides: setOverride(overrides, t, v) };
}
export function setNote(overrides: Override[], t: CellTarget, note: string): Override[] {
  const o = overrides.find((x) => x.line === t.line && x.year === t.year);
  if (!o) return note.trim() ? setOverride(overrides, t, t.ref, note.trim()) : overrides;
  return overrides.map((x) => (x === o ? { ...x, note: note.trim() || null } : x));
}

export type BulkAction = { kind: "pct"; pct: number } | { kind: "ref" } | { kind: "n1" };
/** Action groupée : chaque cible reçoit la référence × (1 + x %), la référence (modification retirée) ou le réel N-1.
 *  Cible sans base connue (référence ou N-1 inconnus) : laissée telle quelle et listée dans `skipped` (jamais 0). */
export function bulkApply(overrides: Override[], targets: CellTarget[], a: BulkAction): { overrides: Override[]; skipped: LineKey[] } {
  let out = overrides; const skipped: LineKey[] = [];
  for (const t of targets) {
    if (a.kind === "ref") { out = setOverride(out, t, null); continue; }
    const base = a.kind === "pct" ? t.ref : t.nMinus1;
    if (base == null) { skipped.push(t.line); continue; }
    out = setOverride(out, t, a.kind === "pct" ? r2(base * (1 + a.pct / 100)) : base);
  }
  return { overrides: out, skipped };
}

// ---------- Lignes visibles ----------
export type GridRow =
  | { kind: "group"; group: Group; id: string }
  | { kind: "line"; key: LineKey; group: Group; depth: number; hasChildren: boolean; memo: boolean; id: string }
  | { kind: "capacity"; id: string };
/** Lignes affichées : groupe (en-tête + sous-total), lignes de premier niveau, sous-lignes si le parent est déplié.
 *  Ligne « …:gross » (mémo brut, hors totaux) : affichée sous son salaire net. */
export function gridRows(result: PlanResult, expanded: Set<string>, collapsedGroups: Set<Group> = new Set(), opts: { flattenPillars?: boolean } = {}): GridRow[] {
  // Vue simple : charges variables listées directement (regroupements par pilier masqués, jamais comptés : totaux = feuilles)
  const hidden = (k: string) => !!opts.flattenPillars && k.startsWith("var:pillar:");
  const lines = result.order.map((k) => result.lines[k]).filter((r) => r && !hidden(r.line.key));
  const parentOf = (l: PlanLine) => (l.parent && hidden(l.parent) ? undefined : l.parent) ?? (isMemo(l) && result.lines[l.key.replace(/:gross$/, "")] ? l.key.replace(/:gross$/, "") : undefined);
  const kids = new Map<string, LineResult[]>();
  for (const r of lines) { const p = parentOf(r.line); if (p && result.lines[p]) kids.set(p, [...(kids.get(p) ?? []), r]); }
  const out: GridRow[] = [];
  const walk = (r: LineResult, depth: number) => {
    const ch = kids.get(r.line.key) ?? [];
    out.push({ kind: "line", key: r.line.key, group: r.line.group, depth, hasChildren: ch.length > 0, memo: isMemo(r.line), id: r.line.key });
    if (ch.length && expanded.has(r.line.key)) for (const c of ch) walk(c, depth + 1);
  };
  for (const g of GROUP_ORDER) {
    const top = lines.filter((r) => r.line.group === g && !(parentOf(r.line) && result.lines[parentOf(r.line)!]));
    if (!top.length) continue;
    out.push({ kind: "group", group: g, id: `group:${g}` });
    if (!collapsedGroups.has(g)) for (const r of top) walk(r, 0);
  }
  out.push({ kind: "capacity", id: "capacity" });
  return out;
}

// ---------- Colonnes ----------
export type ColKey = "n1" | "ytd" | "landing" | "ref" | "plan" | "dRef" | "dLand" | `y${number}`;
export type Col = { key: ColKey; label: string; year?: number; editable: boolean; delta?: boolean };
export function gridCols(result: PlanResult): Col[] {
  const N = result.baseYear; const later = result.years.slice(1);
  return [
    { key: "n1", label: `Réel ${N - 1}`, editable: false }, { key: "ytd", label: "Réel YTD", editable: false },
    { key: "landing", label: `Atterrissage ${N}`, editable: false }, { key: "ref", label: `Référence ${N + 1}`, editable: false },
    { key: "plan", label: `Plan ${N + 1}`, year: N + 1, editable: true },
    { key: "dRef", label: "Δ référence", editable: false, delta: true }, { key: "dLand", label: `Δ atterrissage`, editable: false, delta: true },
    ...later.map((y): Col => ({ key: `y${y}`, label: `Plan ${y}`, year: y, editable: true })),
  ];
}
export const colYear = (c: Col) => c.year ?? null;
/** Colonnes de la vue simple : année en cours (réel + estimé des mois restants), puis les 3 années du plan (modifiables). */
export function simpleCols(result: PlanResult): Col[] {
  const N = result.baseYear;
  // Année en cours : réel saisi + estimation ; la cellule peut aussi être écrite à la main (compte neuf, année sans saisies)
  return [{ key: "landing", label: result.asOf.month >= 12 ? `Réel ${N}` : `${N} · réel + estimé`, year: N, editable: true }, ...result.years.map((y): Col => ({ key: y === N + 1 ? "plan" : `y${y}`, label: `Plan ${y}`, year: y, editable: true }))];
}

/** Colonne de l'année de base (N) : réel et estimation, ou montant écrit à la main. */
export const isBaseCol = (c: Col) => c.key === "landing";
/** Référence d'une cellule : pour N, le montant calculé d'après les saisies ; pour une année du plan, sa référence. */
export const cellRef = (r: LineResult, c: Pick<Col, "key" | "year">): number | null => (c.key === "landing" ? (r.landing.manual ? r.landing.estimate ?? null : r.isNew ? null : r.landing.landing) : c.year != null ? r.years[c.year]?.ref ?? null : null);

/** Valeur d'une ligne pour une colonne (null = inconnu). */
export function lineValue(r: LineResult, col: Col): number | null {
  switch (col.key) {
    case "n1": return r.actualN1.value;
    case "ytd": return r.landing.ytd;
    case "landing": return r.landing.landing;
    case "ref": return r.reference.value;
    case "dRef": return delta(r.years[r.reference.year]?.value ?? null, r.reference.value).abs;
    case "dLand": return delta(r.years[r.reference.year]?.value ?? null, r.landing.landing).abs;
    default: return col.year != null ? r.years[col.year]?.value ?? null : null;
  }
}
/** Écart € et % (base inconnue ou nulle → % inconnu). */
export function delta(value: number | null, base: number | null): { abs: number | null; pct: number | null } {
  if (value == null || base == null) return { abs: null, pct: null };
  const abs = r2(value - base);
  return { abs, pct: Math.abs(base) < 0.005 ? null : r2((abs / Math.abs(base)) * 100) };
}

/** Sous-total d'un groupe pour une colonne (totaux du calcul ; YTD = somme des lignes feuilles). */
export function groupValue(result: PlanResult, g: Group | "capacity", col: Col): number | null {
  const cap = (t: { revenus: number | null; fixes: number | null; variables: number | null; projets: number | null }) =>
    t.revenus == null || t.fixes == null || t.variables == null || t.projets == null ? null : r2(t.revenus - t.fixes - t.variables - t.projets);
  const pick = (t: PlanResult["totals"]["landing"]) => (g === "capacity" ? cap(t) : (t[g] as number | null));
  const N1 = result.years[0];
  switch (col.key) {
    case "n1": return pick(result.totals.actualN1);
    case "landing": return pick(result.totals.landing);
    case "ref": return pick(result.totals.reference);
    case "ytd": {
      const leaves = Object.values(result.lines).filter((r) => !r.isAggregate && !isMemo(r.line));
      const sum = (gr: Group) => r2(leaves.filter((r) => r.line.group === gr).reduce((a, r) => a + (r.landing.ytd ?? 0), 0));
      return g === "capacity" ? r2(sum("revenus") - sum("fixes") - sum("variables") - sum("projets")) : sum(g);
    }
    case "dRef": return delta(groupValue(result, g, { key: "plan", label: "", year: N1, editable: true }), pick(result.totals.reference)).abs;
    case "dLand": return delta(groupValue(result, g, { key: "plan", label: "", year: N1, editable: true }), pick(result.totals.landing)).abs;
    default: return col.year != null && result.totals.plan[col.year] ? pick(result.totals.plan[col.year]) : null;
  }
}
/** Lignes inconnues comptées hors du total (badge « Incomplet » du sous-total). */
export function groupMissing(result: PlanResult, g: Group, col: Col): boolean {
  const t = col.key === "n1" ? result.totals.actualN1 : col.key === "landing" || col.key === "ytd" ? result.totals.landing : col.key === "ref" ? result.totals.reference
    : col.year != null ? result.totals.plan[col.year] : null;
  return !!t?.missing.some((k) => result.lines[k]?.line.group === g);
}

// ---------- Navigation au clavier ----------
export type Pos = { row: number; col: number };
/** Déplacement dans la grille (flèches, Tab / Maj+Tab : cellule suivante, passe à la ligne). */
export function move(pos: Pos, key: string, shift: boolean, nRows: number, nCols: number): Pos | null {
  const clamp = (p: Pos) => ({ row: Math.max(0, Math.min(nRows - 1, p.row)), col: Math.max(0, Math.min(nCols - 1, p.col)) });
  switch (key) {
    case "ArrowUp": return clamp({ ...pos, row: pos.row - 1 });
    case "ArrowDown": case "Enter": return clamp({ ...pos, row: pos.row + 1 });
    case "ArrowLeft": return clamp({ ...pos, col: pos.col - 1 });
    case "ArrowRight": return clamp({ ...pos, col: pos.col + 1 });
    case "Tab": {
      const i = pos.row * nCols + pos.col + (shift ? -1 : 1);
      if (i < 0 || i >= nRows * nCols) return null; // sortie de la grille
      return { row: Math.floor(i / nCols), col: i % nCols };
    }
    case "Home": return { ...pos, col: 0 };
    case "End": return { ...pos, col: nCols - 1 };
    default: return null;
  }
}

// ---------- Version ----------
export function nextVersionLabel(existing: { label: string; baseYear: number; type: string }[], planYear: number, type: "plan" | "reforecast" = "plan") {
  const n = existing.filter((v) => v.baseYear === planYear && v.type === type).length + 1;
  return type === "plan" ? `Plan ${planYear} – v${n}` : `Re-forecast ${planYear} – v${n}`;
}
/** Contrôles envoyés avec la version : toutes les erreurs, puis les avertissements (500 au plus, borne de l'API). */
export function checksForSave(result: PlanResult): CheckItem[] {
  const all = result.checks.map((c) => ({ level: c.level, code: c.code, message: c.message.slice(0, 300), line: c.line ?? null, year: c.year ?? null }));
  return [...all.filter((c) => c.level === "error"), ...all.filter((c) => c.level === "warning")].slice(0, 500);
}
/** Version à enregistrer : chaque ligne (regroupements compris) avec ses cellules N (atterrissage) puis N+1…N+X
 *  (refValue = référence, userValue = chiffre du plan, overridden = modifié, objectifs mensuels = répartition). */
export function versionPayload(result: PlanResult, input: PlanInput, o: { label: string; type: "plan" | "reforecast"; activate: boolean; acknowledge?: boolean }): NewVersion {
  const N = result.baseYear;
  const ov = new Map(input.overrides.map((x) => [`${x.line}|${x.year}`, x]));
  const monthsOf = (r: LineResult, y: number): (number | null)[] | null => {
    const own = r.phasing[y]?.months; if (own) return own;
    if (!r.isAggregate) return null;
    const leaves = Object.values(result.lines).filter((c) => !c.isAggregate && underParent(result, c.line, r.line.key));
    if (!leaves.length || leaves.some((c) => !c.phasing[y])) return null;
    return Array.from({ length: 12 }, (_, i) => r2(leaves.reduce((a, c) => a + c.phasing[y]!.months[i], 0)));
  };
  const lines: SavedLine[] = result.order.map((k, i) => {
    const r = result.lines[k];
    const { parent, pillar, person, ...rest } = r.line;
    return {
      ...rest, parent: parent ?? undefined, pillar: pillar ?? null, person: person ?? null, label: r.line.label.slice(0, 120), method: r.method, order: i,
      cells: [
        // N : montant calculé ; écrit à la main → gardé comme tel, à côté du calculé
        r.landing.manual ? { year: N, refValue: r.landing.estimate ?? null, userValue: r.landing.landing, overridden: true, note: ov.get(`${k}|${N}`)?.note ?? null, baseRefAtOverride: ov.get(`${k}|${N}`)?.baseRefAtOverride ?? null, months: null }
          : { year: N, refValue: r.landing.landing, userValue: null, overridden: false, months: null },
        ...result.years.map((y) => {
          const c = r.years[y]; const x = ov.get(`${k}|${y}`);
          return { year: y, refValue: c?.ref ?? null, userValue: c?.value ?? null, overridden: !!c?.overridden, note: x?.note ?? null, baseRefAtOverride: x?.baseRefAtOverride ?? null, months: monthsOf(r, y) };
        }),
      ],
    } as SavedLine;
  });
  return { label: o.label, type: o.type, baseYear: N + 1, horizon: result.years.length, asOf: { year: result.asOf.year, month: result.asOf.month },
    settingsSnapshot: { settings: input.settings, drivers: input.drivers }, checks: checksForSave(result), lines, activate: o.activate, acknowledge: o.acknowledge };
}
function underParent(result: PlanResult, l: PlanLine, k: LineKey): boolean {
  let p = l.parent;
  for (let i = 0; i < 5 && p; i++) { if (p === k) return true; p = result.lines[p]?.line.parent; }
  return false;
}
