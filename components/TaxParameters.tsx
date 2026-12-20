"use client";
import { useEffect, useState } from "react";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import type { TaxParam } from "@/lib/tax";

const fmt = (p: TaxParam) => p.value == null ? "non disponible"
  : p.unit === "eur" ? `${p.value.toLocaleString("fr-BE")} €`
  : p.unit === "percent" ? `${p.value.toLocaleString("fr-BE")} %`
  : p.unit === "gkm" ? `${p.value.toLocaleString("fr-BE")} g/km`
  : p.unit === "years" ? `${p.value.toLocaleString("fr-BE")} ans`
  : p.unit === "mmdd" ? `${String(Math.round(p.value) % 100).padStart(2, "0")}/${String(Math.floor(p.value / 100)).padStart(2, "0")}`
  : String(p.value);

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
      <p className="text-sm text-muted">
        Valeurs utilisées par les calculs fiscaux de l'application. Aucune n'est codée en dur : chacune a une année, une source et une date de vérification.
        {toCheck > 0 && <> <strong className="text-warning">{toCheck} valeur{toCheck > 1 ? "s" : ""} à vérifier</strong> (source non officielle unique ou montant indexé non publié) : les calculs qui les utilisent le signalent.</>}
        {" "}Aperçu informatif — pas un conseil fiscal ; référence officielle : SPF Finances.
      </p>
      {years.map((y) => (
        <section key={y} aria-labelledby={`y-${y}`}>
          <h2 id={`y-${y}`} className="text-sm font-semibold mb-2 px-1">Revenus {y} <span className="font-normal text-muted">· exercice d'imposition {y + 1} · {list.filter((p) => p.incomeYear === y).length} paramètres</span></h2>
          <ul className="card divide-y divide-line text-sm">
            {list.filter((p) => p.incomeYear === y).map((p) => (
              <li key={p.key + p.region} className="px-4 sm:px-5 py-3 grid sm:grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                <div className="min-w-0">
                  <p className="text-ink">{p.label}{p.region ? <span className="text-muted"> · {({ VL: "Flandre", BXL: "Bruxelles", WAL: "Wallonie" } as Record<string, string>)[p.region] ?? p.region}</span> : null}{(p as any).municipality ? <span className="text-muted"> · {(p as any).municipality}</span> : null}</p>
                  <p className="text-xs text-muted">
                    {p.sourceUrl ? <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{p.sourceLabel}</a> : <span>{p.sourceLabel}</span>}
                    {p.checkedAt && ` · vérifié le ${new Date(p.checkedAt).toLocaleDateString("fr-BE")}`}{(p as any).effectiveFrom && ` · en vigueur au ${new Date((p as any).effectiveFrom).toLocaleDateString("fr-BE")}`}{p.note && ` · ${p.note}`}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="font-semibold tabular-nums">{fmt(p)}</p>
                  <span className={`inline-block text-xs rounded px-1.5 py-0.5 mt-0.5 ${p.value == null ? "bg-negative-soft text-negative" : p.status === "checked" ? "bg-positive-soft text-positive" : "bg-warning-soft text-warning"}`}>{p.value == null ? "inconnu — non utilisé" : p.status === "checked" ? "vérifié" : "à vérifier"}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
