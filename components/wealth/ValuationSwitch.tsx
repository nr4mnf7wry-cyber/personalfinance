"use client";
import clsx from "clsx";
import type { ValuationBasis } from "@/lib/finance/metrics";
import { formatDate } from "@/lib/format";
import { setValuationBasis } from "@/lib/hooks/useValuationBasis";
import { msg } from "@/lib/i18n/wealth";

// Bascule de la base de valorisation, partagée par Vue d'ensemble et Patrimoine (même réglage partout).
export default function ValuationSwitch({ basis, size = "md" }: { basis: ValuationBasis; size?: "sm" | "md" }) {
  return (
    <div role="radiogroup" aria-label={msg("wealth.valuationSwitch.base_de_valorisation")} className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-surface">
      {(["cost", "market"] as const).map((b) => (
        <button key={b} type="button" role="radio" aria-checked={basis === b} onClick={() => setValuationBasis(b)}
          className={clsx("rounded-md", size === "sm" ? "text-caption px-2 py-1" : "text-sm px-3 py-1.5", basis === b ? "bg-ink text-surface" : "text-muted hover:text-ink")}>
          {b === "cost" ? "Prix d'acquisition" : "Valeur de marché"}
        </button>
      ))}
    </div>
  );
}

/** « Données au … » : dates de référence de chaque composante, avec statut. */
export function DataAsOf({ s }: { s: any }) {
  const fmt = (d: Date) => formatDate(d);
  const liq = s.liquidAsOf ? new Date(s.liquidAsOf.year, s.liquidAsOf.month, 0) : null;
  const oldestPrice: string | null = s.portfolio.items.map((i: any) => i.price?.date).filter(Boolean).sort()[0] ?? null;
  const stale = s.marketValueInfo.stale.length, missing = s.marketValueInfo.unpriced.length + s.marketValueInfo.excluded.length;
  const Badge = ({ tone, children }: { tone: "ok" | "warn" | "bad"; children: React.ReactNode }) => (
    <span className={clsx("ml-1 rounded px-1.5 py-0.5 text-caption", tone === "ok" ? "bg-gray-100 text-gray-600" : tone === "warn" ? "bg-warning-soft text-warning" : "bg-negative-soft text-negative")}>{children}</span>
  );
  return (
    <p className="text-small text-muted flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="font-medium text-gray-700">{msg("wealth.valuationSwitch.donnees_au")}</span>
      <span>Liquidités {liq ? fmt(liq) : "—"}{liq ? <Badge tone="ok">{msg("wealth.valuationSwitch.fin_de_mois")}</Badge> : <Badge tone="bad">{msg("wealth.valuationSwitch.non_saisies")}</Badge>}</span>
      <span aria-hidden="true">·</span>
      <span>Investissements {s.valuationBasis === "market" ? (oldestPrice ? `cours au ${fmt(new Date(oldestPrice))}` : "—") : "au prix d'acquisition"}
        {s.valuationBasis === "market" && (missing ? <Badge tone="bad">{missing} sans prix</Badge> : stale ? <Badge tone="warn">{stale} périmé{stale > 1 ? "s" : ""}</Badge> : <Badge tone="ok">{msg("wealth.valuationSwitch.a_jour")}</Badge>)}</span>
      <span aria-hidden="true">·</span>
      <span>Dettes {fmt(new Date())}<Badge tone="ok">{msg("wealth.valuationSwitch.calculees")}</Badge></span>
    </p>
  );
}
