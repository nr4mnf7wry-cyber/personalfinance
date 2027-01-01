"use client";
import { useEffect, useState } from "react";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { formatDate, formatNumber } from "@/lib/format";
import { msg } from "@/lib/i18n/tax";
import type { TaxParam } from "@/lib/tax/params";

const fmt = (p: TaxParam) => p.value == null ? "non disponible"
  : p.unit === "eur" ? `${formatNumber(p.value)} €`
  : p.unit === "percent" ? `${formatNumber(p.value)} %`
  : p.unit === "gkm" ? `${formatNumber(p.value)} g/km`
  : p.unit === "years" ? `${formatNumber(p.value)} ans`
  : p.unit === "mmdd" ? `${String(Math.round(p.value) % 100).padStart(2, "0")}/${String(Math.floor(p.value / 100)).padStart(2, "0")}`
  : p.unit === "yyyymmdd" ? `${String(Math.round(p.value) % 100).padStart(2, "0")}/${String(Math.floor(p.value / 100) % 100).padStart(2, "0")}/${Math.floor(p.value / 10000)}`
  : String(p.value);

/** Retenues sur le salaire (précompte, bonus à l'emploi, cotisation spéciale) : nombreuses, repliées. */
const SALARY = /^(pp|csss|workbonus\.social|pay)\./;
function List({ items }: { items: TaxParam[] }) {
  return (
    <ul className="card divide-y divide-line text-sm">
      {items.map((p) => (
        <li key={p.key + p.region} className="px-4 sm:px-5 py-3 grid sm:grid-cols-[1fr_auto] gap-x-4 gap-y-1">
          <div className="min-w-0">
            <p className="text-ink">{p.label}{p.region ? <span className="text-muted"> · {({ VL: "Flandre", BXL: "Bruxelles", WAL: "Wallonie" } as Record<string, string>)[p.region] ?? p.region}</span> : null}{(p as any).municipality ? <span className="text-muted"> · {(p as any).municipality}</span> : null}</p>
            <details className="text-xs text-muted"><summary className="cursor-pointer w-fit">{msg("tax.taxParameters.source")}</summary>
              {p.sourceUrl ? <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{p.sourceLabel}</a> : <span>{p.sourceLabel}</span>}
              {p.checkedAt && ` · vérifié le ${formatDate(p.checkedAt)}`}{(p as any).effectiveFrom && ` · en vigueur au ${formatDate((p as any).effectiveFrom)}`}{p.note && ` · ${p.note}`}
            </details>
          </div>
          <div className="sm:text-right">
            <p className="font-semibold tabular-nums">{fmt(p)}</p>
            <span className={`inline-block text-xs rounded px-1.5 py-0.5 mt-0.5 ${p.value == null ? "bg-negative-soft text-negative" : p.status === "checked" ? "bg-positive-soft text-positive" : "bg-warning-soft text-warning"}`}>{p.value == null ? "inconnu — non utilisé" : p.status === "checked" ? "vérifié" : "à vérifier"}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function TaxParameters() {
  const [list, setList] = useState<TaxParam[] | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { fetch("/api/tax-parameters").then((r) => (r.ok ? r.json() : Promise.reject())).then(setList).catch(() => setErr(true)); }, []);
  if (err) return <ErrorState message="Impossible de charger les paramètres fiscaux." />;
  if (!list) return <PageSkeleton rows={8} />;
  const years = Array.from(new Set(list.map((p) => p.incomeYear))).sort((a, b) => b - a);
  const toCheck = list.filter((p) => p.status !== "checked").length;
  return (
    <div className="space-y-8 max-w-4xl">
      <p className="text-small flex items-center gap-2">{toCheck > 0 && <strong className="text-warning">{toCheck} à vérifier</strong>}</p>
      {years.map((y) => (
        <section key={y} aria-labelledby={`y-${y}`}>
          <h2 id={`y-${y}`} className="text-sm font-semibold mb-2 px-1">Revenus {y} <span className="font-normal text-muted">· exercice d'imposition {y + 1} · {list.filter((p) => p.incomeYear === y).length} paramètres</span></h2>
          <List items={list.filter((p) => p.incomeYear === y && !SALARY.test(p.key))} />
          {list.some((p) => p.incomeYear === y && SALARY.test(p.key)) && <details className="mt-3"><summary className="cursor-pointer text-small text-muted px-1 py-1">Du brut au net · {list.filter((p) => p.incomeYear === y && SALARY.test(p.key)).length} paramètres</summary><div className="mt-2"><List items={list.filter((p) => p.incomeYear === y && SALARY.test(p.key))} /></div></details>}
        </section>
      ))}
    </div>
  );
}
