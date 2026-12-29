"use client";
import Amount from "@/components/ui/Amount";
import { PILLAR_LABEL } from "@/lib/calendar/month";
import type { GoalOption } from "@/lib/fplan/goalOutcomes";
import type { GoalType } from "@/lib/goals/plan";
import type { GoalStatus } from "@/lib/goals/verdict";

export const TYPE_LABEL: Record<GoalType, string> = { project: "Projet", reserve: "Réserve", wealth: "Patrimoine long terme", debt: "Remboursement de dette" };
export const TYPE_HINT: Record<GoalType, string> = {
  project: "Mettre de côté, puis dépenser (mariage, voyage, travaux).",
  reserve: "Garder un coussin : par exemple 3 à 6 mois de charges fixes.",
  wealth: "Investir sur le long terme ; financé par le plan, probabilité estimée par simulation.",
  debt: "Rembourser un prêt plus vite.",
};
export const STATUS_LABEL: Record<string, string> = { preparation: "En préparation", funding: "Financement", spending: "Dépenses en cours", closed: "Clôturé" };
export const FEAS: Record<GoalStatus, { label: string; cls: string }> = {
  on_track: { label: "Dans les temps", cls: "bg-positive-soft text-positive" },
  at_risk: { label: "À risque", cls: "bg-warning-soft text-warning" },
  not_feasible: { label: "Hors de portée", cls: "bg-negative-soft text-negative" },
  done: { label: "Atteint", cls: "bg-positive-soft text-positive" },
  unknown: { label: "À compléter", cls: "bg-gray-100 text-gray-600" },
};
export const FUNDING_LABEL: Record<string, string> = { "reste-libre": "Reste libre du mois", compte: "Compte courant / épargne", investissements: "Investissements", "epargne-pension": "Épargne-pension" };

export function TypeIcon({ type, className = "" }: { type: GoalType; className?: string }) {
  const d = { project: "M4 7h16v12H4zM9 7V5h6v2", reserve: "M12 3l8 4v5c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V7z", wealth: "M4 19l5-6 4 3 7-9M15 7h5v5", debt: "M4 12h16M12 4v16" }[type];
  return <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 text-accent-strong ${className}`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}
export function FeasBadge({ f }: { f: GoalStatus }) {
  return <span className={`inline-flex rounded px-1.5 py-0.5 text-caption font-medium whitespace-nowrap ${FEAS[f].cls}`}>{FEAS[f].label}</span>;
}
export function Progress({ pct, label }: { pct: number | null; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct == null ? undefined : Math.round(pct * 100)} className="h-1.5 rounded bg-line overflow-hidden">
      {pct != null && <div className="h-full w-full origin-left bg-accent transition-transform duration-500" style={{ transform: `scaleX(${Math.min(1, Math.max(0, pct))})` }} />}
    </div>
  );
}
export const fmtMonth = (d: Date | null) => (d ? d.toLocaleDateString("fr-BE", { month: "short", year: "numeric" }) : "—");

/** Année d'atteinte prévue par le plan (« 2029 », « après 2031 » au-delà de l'horizon, « — » inconnue). */
export const fmtYear = (y: number | null, beyond = false) => (y == null ? "—" : beyond ? `${y} (au-delà du plan)` : String(y));

/** Options du plan pour un objectif en retard, une ligne chacune : « +120 €/mois en 2027 », « reporter à 2030 »,
 *  « réduire Plaisir de 8 % ». Montants via Amount (masquage). */
export function GoalOptions({ options, className = "text-small text-muted space-y-0.5" }: { options: GoalOption[]; className?: string }) {
  if (!options.length) return null;
  return (
    <ul className={className}>
      {options.map((o) => <li key={o.kind}>→ {o.kind === "increase" ? <>+<Amount value={o.perMonth} digits={0} />/mois en {o.year}</> : o.kind === "delay" ? <>reporter à {o.year}</> : <>réduire {PILLAR_LABEL[o.pillar]} de {String(o.pct).replace(".", ",")} %</>}</li>)}
    </ul>
  );
}
