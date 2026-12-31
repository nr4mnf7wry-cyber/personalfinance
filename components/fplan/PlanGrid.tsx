"use client";
// Grille du plan (écran large) : Réel N-1 · Réel YTD · Atterrissage N · Référence N+1 · Plan N+1 · Δ · N+2…N+X.
// Groupes avec sous-totaux (repliables), sous-lignes dépliables, première colonne et en-tête collants, colonnes du plan
// légèrement teintées, cellule modifiée = point or. Clavier : flèches, Entrée (modifier / détail), Tab, Échap ;
// saisie directe d'un chiffre ou de « +3% » sur une cellule du plan. Clic sur un chiffre → tiroir du calcul.
// La saisie ne bloque jamais : la valeur saisie s'affiche aussitôt, les totaux suivent quand le calcul revient.
import clsx from "clsx";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OwnerMark } from "@/components/couple/Rings";
import { Badge, Delta, GoldDot, Money } from "@/components/fplan/parts";
import type { Owner } from "@/lib/couple/names";
import type { LineResult, PlanResult } from "@/lib/fplan/computePlan";
import type { Group, Override } from "@/lib/fplan/types";
import { cellRef, GROUP_LABEL, gridCols, gridRows, groupMissing, groupValue, isBaseCol, lineValue, move, type Col, type GridRow, type Pos } from "@/lib/plan/grid";

type Props = {
  result: PlanResult; overrides: Override[]; readOnly: boolean; readOnlyLines: string[]; busy: boolean;
  onOpen: (key: string, col: Col) => void; onInput: (key: string, year: number, text: string) => string | null;
  selected?: Set<string>; onSelect?: (key: string, on: boolean) => void;
  /** colonnes affichées (défaut : grille complète) ; flat : charges variables sans regroupement par pilier */
  cols?: Col[]; flat?: boolean;
  /** montants du plan précédent (« clé|année ») affichés en petit sous la cellule */
  previous?: Map<string, number | null>; onRemove?: (key: string) => void;
  /** compte à deux : à qui est chaque revenu */
  owners?: Map<string, Owner>;
  /** ligne qui vient d'être ajoutée : la première cellule est ouverte à la saisie */ focusLine?: string | null;
};

/** Modifications par ligne, en gardant le même tableau pour une ligne inchangée (lignes mémorisées : pas de rendu inutile). */
function useOverridesByLine(overrides: Override[]) {
  const prev = useRef(new Map<string, Override[]>());
  return useMemo(() => {
    const next = new Map<string, Override[]>();
    for (const o of overrides) next.set(o.line, [...(next.get(o.line) ?? []), o]);
    for (const [k, v] of Array.from(next.entries())) { const p = prev.current.get(k); if (p && JSON.stringify(p) === JSON.stringify(v)) next.set(k, p); }
    prev.current = next; return next;
  }, [overrides]);
}

/** Montant du plan précédent affiché seulement s'il diffère (≥ 1 €) du montant actuel. */
const prevDiffers = (previous: Map<string, number | null> | undefined, r: PlanResult["lines"][string], year: number) => {
  const p = previous?.get(`${r.line.key}|${year}`); const v = r.years[year]?.value ?? null;
  return p !== undefined && (p == null || v == null ? p !== v : Math.abs(p - v) >= 1);
};
const NO_SELECTION = new Set<string>();
/** Année en cours calculée d'après les saisies (pas écrite à la main) : le clic montre le calcul. */
const known = (r: LineResult) => !r.landing.manual && !r.isNew && r.landing.landing != null;
const baseKnown = (row: GridRow, result: PlanResult) => row.kind !== "line" || known(result.lines[row.key]);
export default function PlanGrid({ result, overrides, readOnly, readOnlyLines, busy, onOpen, onInput, selected = NO_SELECTION, onSelect, cols: colsProp, flat, previous, onRemove, owners, focusLine }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [collapsed, setCollapsed] = useState<Set<Group>>(() => new Set());
  const rows = useMemo(() => gridRows(result, expanded, collapsed, { flattenPillars: flat }), [result, expanded, collapsed, flat]);
  const cols = useMemo(() => colsProp ?? gridCols(result), [result, colsProp]);
  const [pos, setPos] = useState<Pos>({ row: 0, col: Math.max(0, cols.findIndex((c) => c.editable && !isBaseCol(c))) });
  const [edit, setEdit] = useState<{ pos: Pos; initial: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLTableElement>(null);
  const byLine = useOverridesByLine(overrides);
  const ro = useMemo(() => new Set(readOnlyLines), [readOnlyLines]);
  const st = useRef({ rows, cols, edit, onInput, onOpen }); st.current = { rows, cols, edit, onInput, onOpen };

  const editableAt = useCallback((p: Pos) => {
    const r = rows[p.row]; const c = cols[p.col];
    return !readOnly && !!c?.editable && r?.kind === "line" && !result.lines[r.key].isAggregate && !r.memo && !ro.has(r.key);
  }, [rows, cols, readOnly, result, ro]);
  const focus = useCallback((p: Pos) => { setPos(p); requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>(`[data-cell="${p.row}:${p.col}"]`)?.focus()); }, []);
  const toggle = useCallback((k: string) => setExpanded((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; }), []);
  const toggleGroup = (g: Group) => setCollapsed((s) => { const n = new Set(s); if (n.has(g)) n.delete(g); else n.add(g); return n; });

  const commit = useCallback((p: Pos, text: string) => {
    const { rows: rs, cols: cs, onInput: inp } = st.current; const r = rs[p.row]; const c = cs[p.col];
    if (r?.kind !== "line" || c.year == null) return true;
    const e = inp(r.key, c.year, text); setErr(e); return !e;
  }, []);
  // Fin de saisie dans la cellule : Entrée (ligne suivante), Tab (cellule suivante), Échap (annuler), sortie du champ
  const endEdit = useCallback((how: "Enter" | "Tab" | "Escape" | "blur", text: string, shift = false) => {
    const e = st.current.edit; if (!e) return;
    if (how === "Escape") { setEdit(null); setErr(null); focus(e.pos); return; }
    if (!commit(e.pos, text)) return;
    setEdit(null);
    if (how !== "blur") focus(move(e.pos, how, shift, st.current.rows.length, st.current.cols.length) ?? e.pos);
  }, [commit, focus]);
  // Clic : cellule du plan → saisie directe ; autre chiffre → détail du calcul. Année en cours : saisie directe si rien n'est
  // calculé ou si le montant est déjà écrit à la main, sinon le détail (où il peut être remplacé).
  const open = useCallback((k: string, c: Col, p?: Pos, direct = true) => {
    if (p && direct && st.current.cols[p.col]?.editable && editableRef.current(p)) { setPos(p); setEdit({ pos: p, initial: "" }); return; }
    st.current.onOpen(k, c);
  }, []);
  const editableRef = useRef(editableAt); editableRef.current = editableAt;
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!focusLine || opened.current === focusLine) return; const row = rows.findIndex((r) => r.kind === "line" && r.key === focusLine); const col = cols.findIndex((c) => c.editable);
    if (row < 0 || col < 0) return; opened.current = focusLine; setPos({ row, col }); setEdit({ pos: { row, col }, initial: "" });
  }, [focusLine, rows, cols]);
  const onKey = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement; if (edit || !target.dataset.cell) return;
    if (e.key === "Enter") { e.preventDefault(); if (editableAt(pos) && !(isBaseCol(cols[pos.col]) && baseKnown(rows[pos.row], result))) setEdit({ pos, initial: "" }); else { const r = rows[pos.row]; if (r.kind === "line") onOpen(r.key, cols[pos.col]); } return; }
    if (e.key === "Delete" || e.key === "Backspace") { if (editableAt(pos)) { e.preventDefault(); commit(pos, ""); } return; }
    if (e.key.length === 1 && /[0-9+\-=×x*.,]/i.test(e.key) && !e.ctrlKey && !e.metaKey && editableAt(pos)) { e.preventDefault(); setEdit({ pos, initial: e.key }); return; }
    const n = move(pos, e.key, e.shiftKey, rows.length, cols.length);
    if (n) { e.preventDefault(); focus(n); }
  };

  return (
    <div className="space-y-2">
      {err && <p role="alert" className="text-caption text-negative">{err}</p>}
      <div className="overflow-auto max-h-[75vh] border-y border-line" aria-busy={busy}>
        <table ref={ref} role="grid" aria-label="Plan pluriannuel" className="plan-grid w-full text-small border-separate border-spacing-0" onKeyDown={onKey}>
          <thead>
            <tr>
              <th scope="col" className="plan-grid-head plan-grid-first text-left">Ligne</th>
              {cols.map((c) => <th key={c.key} scope="col" className={clsx("plan-grid-head text-right", c.editable && !isBaseCol(c) && "is-plan", c.delta && "is-delta")}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => row.kind === "group"
              ? <GroupRow key={row.id} row={row} i={i} result={result} cols={cols} activeCol={pos.row === i ? pos.col : -1} open={!collapsed.has(row.group)} onToggle={() => toggleGroup(row.group)} onFocus={setPos} />
              : row.kind === "capacity"
              ? <GroupRow key={row.id} row={row} i={i} result={result} cols={cols} activeCol={pos.row === i ? pos.col : -1} onFocus={setPos} />
              : <LineRow key={row.id} row={row} i={i} r={result.lines[row.key]} cols={cols} activeCol={pos.row === i ? pos.col : -1} ov={byLine.get(row.key)} readOnly={readOnly || ro.has(row.key)}
                  expanded={expanded.has(row.key)} onToggle={toggle} editCol={edit?.pos.row === i ? edit.pos.col : -1} editInitial={edit?.pos.row === i ? edit.initial : ""} endEdit={endEdit}
                  onOpen={open} onFocus={setPos} selected={selected.has(row.key)} onSelect={onSelect} previous={previous} onRemove={onRemove} owner={owners?.get(row.key)} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function GroupRow({ row, i, result, cols, activeCol, open, onToggle, onFocus }: { row: Extract<GridRow, { kind: "group" | "capacity" }>; i: number; result: PlanResult; cols: Col[]; activeCol: number;
  open?: boolean; onToggle?: () => void; onFocus: (p: Pos) => void }) {
  const g = row.kind === "group" ? row.group : "capacity";
  return (
    <tr className={clsx("plan-grid-group", row.kind === "capacity" && "is-capacity")}>
      <th scope="row" className="plan-grid-first text-left">
        {onToggle ? <button type="button" onClick={onToggle} aria-expanded={open} className="inline-flex items-center gap-1.5 font-semibold text-ink">
          <span aria-hidden="true" className={clsx("plan-caret", open && "is-open")}>›</span>{GROUP_LABEL[g as Group]}</button>
          : <span className="font-semibold text-ink">Capacité d&apos;épargne</span>}
      </th>
      {cols.map((c, j) => (
        <td key={c.key} className={clsx("text-right tabular-nums font-semibold", c.editable && !isBaseCol(c) && "is-plan", c.delta && "is-delta")}>
          <span data-cell={`${i}:${j}`} tabIndex={activeCol === j ? 0 : -1} onFocus={() => onFocus({ row: i, col: j })} className="plan-cell">
            <Money value={groupValue(result, g, c)} />
            {g !== "capacity" && !c.delta && groupMissing(result, g as Group, c) && <span className="plan-missing" title="Incomplet : lignes inconnues hors total">*</span>}
          </span>
        </td>
      ))}
    </tr>
  );
}

function EditInput({ label, initial, endEdit }: { label: string; initial: string; endEdit: (how: "Enter" | "Tab" | "Escape" | "blur", text: string, shift?: boolean) => void }) {
  const [text, setText] = useState(initial);
  const done = useRef(false);
  return (
    <input autoFocus aria-label={label} className="plan-edit" value={text} inputMode="decimal" autoComplete="off" data-money-input
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Tab" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done.current = true; endEdit(e.key, text, e.shiftKey); } }}
      onBlur={() => { if (!done.current) endEdit("blur", text); }} />
  );
}

type LineProps = { row: Extract<GridRow, { kind: "line" }>; i: number; r: LineResult; cols: Col[]; activeCol: number; ov: Override[] | undefined; readOnly: boolean; expanded: boolean;
  onToggle: (k: string) => void; editCol: number; editInitial: string; endEdit: (how: "Enter" | "Tab" | "Escape" | "blur", text: string, shift?: boolean) => void;
  onOpen: (k: string, c: Col, p?: Pos, direct?: boolean) => void; onFocus: (p: Pos) => void; selected: boolean; onSelect?: (k: string, on: boolean) => void;
  previous?: Map<string, number | null>; onRemove?: (key: string) => void; owner?: Owner };
const LineRow = memo(function LineRow({ row, i, r, cols, activeCol, ov, readOnly, expanded, onToggle, editCol, editInitial, endEdit, onOpen, onFocus, selected, onSelect, previous, onRemove, owner }: LineProps) {
  const N1 = r.reference.year;
  const canSelect = !!onSelect && !readOnly && !r.isAggregate && !row.memo;
  const ovOf = (y: number) => ov?.find((o) => o.year === y);
  const shown = (c: Col): number | null => {
    if (c.year == null) return lineValue(r, c);
    const o = ovOf(c.year); const cell = r.years[c.year];
    if (isBaseCol(c)) return o ? o.value : cellRef(r, c);
    if (r.isAggregate) return cell?.value ?? null;
    return o ? o.value : cell?.overridden ? cell.ref : cell?.value ?? null; // valeur saisie affichée aussitôt
  };
  const plan = shown({ key: "plan", label: "", year: N1, editable: true });
  return (
    <tr className={clsx("plan-grid-line", row.memo && "is-memo", selected && "is-selected")}>
      <th scope="row" className="plan-grid-first text-left font-normal">
        <span className="flex items-center gap-1.5 min-w-0" style={{ paddingLeft: row.depth * 16 }}>
          {canSelect ? <input type="checkbox" aria-label={`Choisir ${r.line.label}`} className="plan-check" checked={selected} onChange={(e) => onSelect?.(r.line.key, e.target.checked)} />
            : onSelect ? <span className="w-4 shrink-0" aria-hidden="true" /> : null}
          {row.hasChildren ? <button type="button" onClick={() => onToggle(r.line.key)} aria-expanded={expanded} aria-label={`${expanded ? "Replier" : "Déplier"} ${r.line.label}`} className={clsx("plan-caret", expanded && "is-open")}>›</button>
            : owner !== undefined ? <OwnerMark owner={owner} size={12} /> : <span className="w-3 shrink-0" aria-hidden="true" />}
          <span className={clsx("truncate", row.memo ? "text-muted" : "text-ink")} title={r.line.label}>{r.line.label}</span>
          {r.landing.incomplete && r.landing.landing != null && <Badge kind="incomplete" className="ml-1" />}
          {!r.landing.incomplete && r.landing.fallback && <Badge kind="estimate" className="ml-1" />}
          {onRemove && r.line.key.startsWith("man:") && !readOnly && <button type="button" onClick={() => onRemove(r.line.key)} aria-label={`Retirer ${r.line.label}`} title="Retirer la ligne" className="ml-1 text-muted hover:text-negative">×</button>}
        </span>
      </th>
      {cols.map((c, j) => {
        const cell = c.year != null ? r.years[c.year] : null; const o = c.year != null ? ovOf(c.year) : undefined;
        return (
          <td key={c.key} className={clsx("text-right tabular-nums", c.editable && !isBaseCol(c) && !readOnly && !r.isAggregate && !row.memo && "is-plan", c.delta && "is-delta")}>
            {editCol === j ? <EditInput label={`${r.line.label} ${c.label}`} initial={editInitial} endEdit={endEdit} /> : (
              <span role="gridcell" data-cell={`${i}:${j}`} tabIndex={activeCol === j ? 0 : -1} onFocus={() => onFocus({ row: i, col: j })} onClick={() => onOpen(r.line.key, c, { row: i, col: j }, !isBaseCol(c) || !!o || !known(r))} className={clsx("plan-cell cursor-pointer", isBaseCol(c) && !readOnly && shown(c) == null && "is-empty")}>
                {o && <GoldDot title={isBaseCol(c) ? "Écrit à la main" : undefined} />}
                {cell?.refChanged && <span title="Référence modifiée" className="plan-refchanged"><span className="sr-only">Référence modifiée</span></span>}
                {c.delta ? <Delta value={plan} base={c.key === "dRef" ? r.reference.value : r.landing.landing} compact /> : <Money value={shown(c)} />}
                {o?.note && <span className="sr-only"> Note : {o.note}</span>}
                {isBaseCol(c) && o && cellRef(r, c) != null && Math.abs(cellRef(r, c)! - o.value) >= 1 && <span className="plan-prev" title="D'après vos saisies">saisies <Money value={cellRef(r, c)} /></span>}
                {c.year != null && prevDiffers(previous, r, c.year) && <span className="plan-prev" title="Plan précédent">préc. <Money value={previous?.get(`${r.line.key}|${c.year}`) ?? null} /></span>}
              </span>
            )}
          </td>
        );
      })}
    </tr>
  );
});
