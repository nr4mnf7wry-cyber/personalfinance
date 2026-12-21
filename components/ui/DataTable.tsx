"use client";

import clsx from "clsx";
import { useMemo, useState } from "react";
import { useProgressive, MoreRows } from "@/lib/hooks/useProgressive";

// Tableau de données standard :
//  - tri par colonne (aria-sort), en-tête collant, nombres alignés à droite en chiffres tabulaires ;
//  - ligne de sous-total optionnelle ;
//  - sur mobile, chaque ligne devient une fiche (libellé : valeur) — pas de défilement horizontal.
// Une valeur null est rendue « — » (non disponible), jamais 0.
export type Column<T> = {
  key: string;
  header: string;
  numeric?: boolean;
  sortValue?: (row: T) => number | string | null;
  render: (row: T) => React.ReactNode;
  primary?: boolean;       // titre de la fiche sur mobile
  hideOnMobile?: boolean;
};

export default function DataTable<T>({ rows, columns, rowKey, caption, total, defaultSort, empty = "Aucune donnée" }: {
  rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string; caption: string;
  total?: { label: string; cells: Record<string, React.ReactNode> };
  defaultSort?: { key: string; dir: "asc" | "desc" }; empty?: string;
}) {
  const [sort, setSort] = useState(defaultSort ?? null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = col.sortValue!(a), vb = col.sortValue!(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1; if (vb == null) return -1; // inconnus toujours en fin de liste
      return (typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "fr")) * dir;
    });
  }, [rows, columns, sort]);
  const desk = useProgressive(sorted, 80);
  const mob = useProgressive(sorted, 40);

  const toggle = (key: string) => setSort((s) => (s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }));
  if (!rows.length) return <p className="text-small text-muted py-6 text-center border-y border-line">{empty}</p>;
  const primary = columns.find((c) => c.primary) ?? columns[0];

  return (
    <>
      {/* Ordinateur et tablette */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-body">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-surface z-[1]">
            <tr className="border-b border-line">
              {columns.map((c) => {
                const active = sort?.key === c.key;
                return (
                  <th key={c.key} scope="col" aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={clsx("py-2 px-3 first:pl-0 last:pr-0 text-caption font-medium text-muted whitespace-nowrap", c.numeric ? "text-right" : "text-left")}>
                    {c.sortValue ? (
                      <button type="button" onClick={() => toggle(c.key)} className="inline-flex items-center gap-1 hover:text-ink">
                        {c.header}<span aria-hidden="true" className={active ? "text-ink" : "opacity-30"}>{active && sort!.dir === "asc" ? "↑" : "↓"}</span>
                      </button>
                    ) : c.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {desk.visible.map((r) => (
              <tr key={rowKey(r)} className="hover:bg-gray-50">
                {columns.map((c) => (
                  <td key={c.key} className={clsx("py-2.5 px-3 first:pl-0 last:pr-0", c.numeric && "text-right tabular-nums whitespace-nowrap")}>{c.render(r)}</td>
                ))}
              </tr>
            ))}
            <MoreRows p={desk} as="tr" />
          </tbody>
          {total && (
            <tfoot>
              <tr className="border-t-2 border-ink/20 font-semibold">
                {columns.map((c, i) => (
                  <td key={c.key} className={clsx("py-2.5 px-3 first:pl-0 last:pr-0", c.numeric && "text-right tabular-nums whitespace-nowrap")}>
                    {i === 0 ? total.label : total.cells[c.key] ?? null}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Mobile : fiches */}
      <ul className="md:hidden divide-y divide-line border-y border-line" aria-label={caption}>
        {mob.visible.map((r) => (
          <li key={rowKey(r)} className="py-3">
            <div className="font-medium text-ink">{primary.render(r)}</div>
            <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1">
              {columns.filter((c) => c !== primary && !c.hideOnMobile).map((c) => (
                <div key={c.key} className="contents">
                  <dt className="text-caption text-muted">{c.header}</dt>
                  <dd className={clsx("text-small", c.numeric && "text-right tabular-nums")}>{c.render(r)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
        {total && (
          <li className="py-3 font-semibold">
            <p>{total.label}</p>
            <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1">
              {columns.filter((c) => total.cells[c.key] != null).map((c) => (
                <div key={c.key} className="contents"><dt className="text-caption text-muted font-normal">{c.header}</dt><dd className="text-small text-right tabular-nums">{total.cells[c.key]}</dd></div>
              ))}
            </dl>
          </li>
        )}
        <MoreRows p={mob} as="li" />
      </ul>
    </>
  );
}
