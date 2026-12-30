"use client";

import clsx from "clsx";
import { useRef, useState } from "react";
import { useBlur } from "@/components/layout/BlurToggle";
import Amount from "@/components/ui/Amount";
import Masked from "@/components/ui/Masked";
import { formatEur, formatPct } from "@/lib/format";
import { reducedMotion, useReveal } from "@/lib/hooks/useReveal";
import { msg } from "@/lib/i18n/charts";

// Boîte à outils commune des graphiques.
//  - MoneyTooltip : valeur exacte, période, statut ; « non disponible » pour une donnée manquante ;
//    en mode confidentialité, les montants sont masqués (la forme et les % restent visibles).
//  - MONEY_AXIS : classe à poser sur un axe en euros — ses graduations sont masquées en mode confidentialité.
//  - ChartFrame : titre, question, résumé textuel, et bascule « Voir les données » (alternative accessible).

export const MONEY_AXIS = "money-axis";
/** Tracé animé des séries (à étaler sur Line, Area, Bar) ; désactivé avec « Réduire les
 *  animations » et sur mobile (redessin coûteux sur un processeur lent). */
export const CHART_MOTION = () => ({ isAnimationActive: !reducedMotion() && !matchMedia("(pointer: coarse)").matches, animationDuration: 700, animationEasing: "ease-out" as const });

type Entry = { name?: string; value?: number | number[] | null; color?: string; dataKey?: string; payload?: any };

export function MoneyTooltip({ active, payload: raw, label, labelFormatter, statusKey, pctKeys = [], digits = 0, hideKeys = [] }: {
  active?: boolean; payload?: Entry[]; label?: any; labelFormatter?: (l: any) => string;
  statusKey?: string; pctKeys?: string[]; digits?: number; hideKeys?: string[];
}) {
  const { blurred } = useBlur();
  const payload = raw?.filter((p) => !hideKeys.includes(String(p.dataKey)));
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload ?? {};
  const status: string | undefined = statusKey ? row[statusKey] : undefined;
  const fmt = (v: number) => (blurred ? "•••" : formatEur(v, digits));
  return (
    <div className="bg-surface border border-line rounded-lg shadow-elev-2 px-3 py-2 text-small min-w-[150px]">
      <p className="text-caption text-muted mb-1">{labelFormatter ? labelFormatter(label) : label}</p>
      <ul className="space-y-0.5">
        {payload.map((p, i) => {
          const isPct = pctKeys.includes(String(p.dataKey));
          const v = p.value;
          return (
            <li key={i} className="flex items-center justify-between gap-4 tabular-nums">
              <span className="flex items-center gap-1.5 text-gray-700"><span aria-hidden="true" className="w-2 h-2 rounded-sm" style={{ background: p.color }} />{p.name}</span>
              <span className="text-ink font-medium">
                {v == null ? <span className="text-muted font-normal">{msg("charts.kpi.non_disponible_2")}</span>
                  : Array.isArray(v) ? `${fmt(v[0])} – ${fmt(v[1])}`
                  : isPct ? formatPct(v) : fmt(v)}
              </span>
            </li>
          );
        })}
      </ul>
      {status && <p className="text-caption text-muted mt-1">{status}</p>}
    </div>
  );
}

export type TableView = { columns: { label: string; numeric?: boolean; pct?: boolean }[]; rows: (string | number | null)[][] };

export function ChartFrame({ title, question, summary, table, children, actions, className }: {
  title: string; question?: string; summary: string; table?: TableView; children: React.ReactNode;
  actions?: React.ReactNode; className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const id = title.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-");
  return (
    <figure className={clsx("min-w-0", className)} aria-labelledby={`${id}-t`} aria-describedby={`${id}-s`}>
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h3 id={`${id}-t`} className="text-h3 text-ink">{title}</h3>
          {question && <p className="sr-only">{question}</p>}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          {table && (
            <button type="button" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}
              className="text-caption text-muted hover:text-ink underline-offset-2 hover:underline">
              {asTable ? "Voir le graphique" : "Voir les données"}
            </button>
          )}
        </div>
      </div>
      {asTable && table ? <DataView table={table} caption={title} /> : <ChartDraw>{children}</ChartDraw>}
      <figcaption id={`${id}-s`} className="sr-only"><Masked text={summary} /></figcaption>
    </figure>
  );
}

function DataView({ table, caption }: { table: TableView; caption: string }) {
  return (
    <div className="max-h-80 overflow-auto border-y border-line">
      <table className="w-full text-small">
        <caption className="sr-only">{caption} — données</caption>
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-line">
            {table.columns.map((c) => <th key={c.label} scope="col" className={clsx("py-1.5 px-2 first:pl-0 font-medium text-caption text-muted", c.numeric ? "text-right" : "text-left")}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {table.rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => {
                const c = table.columns[j];
                return (
                  <td key={j} className={clsx("py-1.5 px-2 first:pl-0", c?.numeric && "text-right tabular-nums")}>
                    {v == null ? <span className="text-muted">{msg("charts.kpi.non_disponible_2")}</span>
                      : typeof v === "number" ? (c?.pct ? formatPct(v) : <Amount value={v} digits={0} />) : v}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Tracé à la première apparition : un cache se retire de gauche à droite (transform uniquement, une seule fois). */
function ChartDraw({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useReveal(ref);
  return <div ref={ref} className={clsx("chart-draw", visible && "is-visible")}>{children}<span className="chart-cover" aria-hidden="true" /></div>;
}
