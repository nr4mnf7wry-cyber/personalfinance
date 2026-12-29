"use client";
// Plan annuel — petits éléments partagés : libellés, badges (Référence, Modifié, Estimé, Incomplet, Référence modifiée),
// montant ou « — », écart € et %, point « modifié » (or).
import clsx from "clsx";
import { useEffect, useState } from "react";
import Amount from "@/components/ui/Amount";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { formatPct } from "@/lib/format";
import type { LineResult } from "@/lib/fplan/computePlan";
import { flagCode } from "@/lib/fplan/explain";
import type { LandingMethod, PhasingRule } from "@/lib/fplan/types";
import { delta } from "@/lib/plan/grid";

export const METHOD_LABEL: Record<LandingMethod, string> = { schedule: "Échéancier", seasonal: "Saisonnier", run_rate: "Rythme récent", last_year: "Comme l'an dernier", manual: "Manuel" };
export const PHASING_LABEL: Record<PhasingRule["kind"], string> = { even: "Uniforme", seasonal: "Profil de l'an dernier", months: "Mois choisis", schedule: "Échéancier" };
export const monthLabel = (k: string) => { const [y, m] = k.split("-").map(Number); return `${MONTH_SHORT[m - 1]} ${y}`; };

export type BadgeKind = "ref" | "modified" | "estimate" | "incomplete" | "refChanged";
const BADGE: Record<BadgeKind, { label: string; cls: string }> = {
  ref: { label: "Référence", cls: "bg-gray-100 text-gray-600" },
  modified: { label: "Modifié", cls: "bg-cream text-accent-strong" },
  estimate: { label: "Estimé", cls: "bg-info-soft text-info" },
  incomplete: { label: "Incomplet", cls: "bg-warning-soft text-warning" },
  refChanged: { label: "Référence modifiée", cls: "bg-warning-soft text-warning" },
};
export function Badge({ kind, className }: { kind: BadgeKind; className?: string }) {
  const b = BADGE[kind];
  return <span className={clsx("inline-flex items-center rounded px-1.5 py-0.5 text-caption font-medium whitespace-nowrap", b.cls, className)}>{b.label}</span>;
}
const ESTIMATED = new Set(["run_rate_first_year", "filled_run_rate", "missing_month", "carried_forward", "run_rate_short", "seasonal_ratio_unavailable", "driver_month_missing"]);
/** Badges d'une ligne pour une année du plan (ou l'atterrissage si year = null). */
export function badgesOf(r: LineResult, year: number | null): BadgeKind[] {
  const out: BadgeKind[] = [];
  const flags = year == null ? r.landing.explain.flags : r.years[year]?.explain.flags ?? [];
  const cell = year == null ? null : r.years[year];
  if (cell?.overridden) out.push("modified"); else if (year != null) out.push("ref");
  if (cell?.refChanged) out.push("refChanged");
  if (flags.some((f) => ESTIMATED.has(flagCode(f))) || r.landing.fallback) out.push("estimate");
  if (r.landing.incomplete || (year == null ? r.landing.landing == null : cell?.value == null)) out.push("incomplete");
  return out;
}

export function Money({ value, digits = 0, className }: { value: number | null | undefined; digits?: number; className?: string }) {
  return value == null ? <span className={clsx("text-muted", className)}>—</span> : <Amount value={value} digits={digits} className={className} />;
}
/** Écart € et % ; signe explicite. */
export function Delta({ value, base, compact }: { value: number | null; base: number | null; compact?: boolean }) {
  const d = delta(value, base);
  if (d.abs == null) return <span className="text-muted">—</span>;
  // Aucun écart : un simple tiret discret, la ligne reste lisible (pas de « 0 € · 0,0 % » répété)
  if (Math.abs(d.abs) < 0.5) return <span className="text-muted" aria-label="Aucun écart">·</span>;
  return (
    <span className="tabular-nums whitespace-nowrap">
      {d.abs > 0.004 ? "+" : ""}<Amount value={d.abs} digits={0} />
      {d.pct != null && <span className={clsx("text-muted", compact ? "block text-caption" : "ml-1.5 text-caption")}>{formatPct(d.pct, 1, true)}</span>}
    </span>
  );
}
export const GoldDot = ({ title = "Modifié" }: { title?: string }) => <span aria-label={title} title={title} className="inline-block w-1.5 h-1.5 rounded-full bg-accent shrink-0" />;

/** Écran large (≥ 768 px) : grille ; sinon liste par groupe. */
export function useWide() {
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const on = () => setWide(mq.matches); on();
    mq.addEventListener("change", on); return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}
