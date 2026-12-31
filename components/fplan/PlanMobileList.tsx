"use client";
// Plan (écran étroit) : liste par groupe pour une année (sélecteur d'année + glissement gauche/droite).
// Toucher une ligne ouvre le tiroir en bas d'écran (référence au-dessus du champ).
import clsx from "clsx";
import { useMemo, useRef, useState } from "react";
import { OwnerMark } from "@/components/couple/Rings";
import { Badge, GoldDot, Money } from "@/components/fplan/parts";
import Segmented from "@/components/ui/Segmented";
import type { Owner } from "@/lib/couple/names";
import type { PlanResult } from "@/lib/fplan/computePlan";
import type { Group, Override } from "@/lib/fplan/types";
import { cellRef, GROUP_LABEL, gridRows, groupValue, isBaseCol, simpleCols, type Col } from "@/lib/plan/grid";

export default function PlanMobileList({ result, overrides, onOpen, owners }: { result: PlanResult; overrides: Override[]; onOpen: (key: string, col: Col) => void; owners?: Map<string, Owner> }) {
  // Année en cours (réel, à écrire à la main s'il n'y a pas de saisies), puis les années du plan
  const cols = useMemo(() => simpleCols(result), [result]);
  const [yi, setYi] = useState(() => (result.totals.landing.revenus == null ? 0 : 1));
  const col = cols[Math.min(yi, cols.length - 1)];
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const rows = useMemo(() => gridRows(result, expanded, new Set(), { flattenPillars: true }), [result, expanded]);
  const ov = useMemo(() => new Map(overrides.map((o) => [`${o.line}|${o.year}`, o])), [overrides]);
  const x0 = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    onTouchStart: (e: React.TouchEvent) => { x0.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = x0.current; x0.current = null; if (!s) return;
      const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) setYi((i) => Math.max(0, Math.min(cols.length - 1, i + (dx < 0 ? 1 : -1))));
    },
  };
  const toggle = (k: string) => setExpanded((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <div className="space-y-3">
      <Segmented label="Année du plan" items={cols.map((c, i) => ({ id: String(i), label: String(c.year) }))} value={String(yi)} onChange={(v) => setYi(Number(v))} />
      <div {...swipe}>
        {rows.map((row) => {
          if (row.kind === "group" || row.kind === "capacity") {
            const g = row.kind === "group" ? row.group : "capacity";
            return (
              <div key={row.id} className={clsx("flex items-baseline justify-between pt-5 pb-2 border-b", g === "capacity" ? "border-ink" : "border-gray-300")}>
                <h3 className="text-small font-semibold text-ink">{g === "capacity" ? "Capacité d'épargne" : GROUP_LABEL[g as Group]}</h3>
                <Money value={groupValue(result, g, col)} className="text-small font-semibold" />
              </div>
            );
          }
          const r = result.lines[row.key]; const cell = r.years[col.year!]; const o = ov.get(`${row.key}|${col.year}`);
          const base = isBaseCol(col);
          const value = base ? (o ? o.value : cellRef(r, col)) : r.isAggregate ? cell?.value ?? null : o ? o.value : cell?.overridden ? cell.ref : cell?.value ?? null;
          return (
            <div key={row.id} className={clsx("flex items-center gap-2 border-b border-line min-h-[48px]", row.memo && "text-muted")} style={{ paddingLeft: row.depth * 14 }}>
              {row.hasChildren ? <button type="button" onClick={() => toggle(row.key)} aria-expanded={expanded.has(row.key)} aria-label={`${expanded.has(row.key) ? "Replier" : "Déplier"} ${r.line.label}`}
                className={clsx("plan-caret w-8 h-10", expanded.has(row.key) && "is-open")}>›</button> : owners?.has(row.key) ? <OwnerMark owner={owners.get(row.key)} size={14} /> : <span className="w-2" aria-hidden="true" />}
              <button type="button" onClick={() => onOpen(row.key, col)} className="flex-1 min-w-0 flex items-center justify-between gap-3 py-2 text-left">
                <span className="min-w-0">
                  <span className="block truncate text-small text-ink">{r.line.label}</span>
                  <span className="flex items-center gap-1.5 text-caption text-muted">{base ? o && cellRef(r, col) != null && <>Saisies <Money value={cellRef(r, col)} /></> : <>Réf. <Money value={cell?.ref ?? null} /></>}
                    {r.landing.incomplete && r.landing.landing != null && <Badge kind="incomplete" />}{cell?.refChanged && <Badge kind="refChanged" />}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0 text-small font-medium">{o && <GoldDot />}<Money value={value} /></span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
