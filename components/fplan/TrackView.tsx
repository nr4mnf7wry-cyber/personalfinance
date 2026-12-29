"use client";
// Plan › suivi de l'année en cours : plan enregistré face au réel saisi (alimenté chaque mois par la saisie).
// Chiffres : lib/plan/track.ts (plan à date = objectifs mensuels du plan ; réel à date = saisies des mois complets).
import clsx from "clsx";
import { Money } from "@/components/fplan/parts";
import Statement from "@/components/ui/Statement";
import { monthShort } from "@/lib/fplan/explain";
import type { Group } from "@/lib/fplan/types";
import { GROUP_LABEL } from "@/lib/plan/grid";
import type { Track, TrackTotals } from "@/lib/plan/track";

const GROUPS: Group[] = ["revenus", "fixes", "variables", "projets"];

/** Écart coloré : pour un revenu, plus = mieux ; pour une charge, plus = dépassement. */
function Gap({ value, group }: { value: number | null; group: Group | "capacity" }) {
  if (value == null) return <span className="text-muted">—</span>;
  if (Math.abs(value) < 0.5) return <span className="text-muted">·</span>;
  const good = group === "revenus" || group === "capacity" ? value > 0 : value < 0;
  return <span className={good ? "text-positive" : "text-negative"}>{value > 0 ? "+" : "−"}<Money value={Math.abs(value)} /></span>;
}

export default function TrackView({ track }: { track: Track }) {
  const { year: Y, month: M, laterYears } = track;
  const upTo = M === 0 ? "aucun mois complet" : `fin ${monthShort(M)}`;
  const c = track.capacity;
  const cells = (t: TrackTotals, group: Group | "capacity", strong = false) => (
    <>
      <td className={clsx("text-right tabular-nums", strong && "font-semibold")}><Money value={t.plan} /></td>
      <td className={clsx("text-right tabular-nums", strong && "font-semibold")}><Money value={t.planToDate} /></td>
      <td className={clsx("text-right tabular-nums is-plan", strong && "font-semibold")}><Money value={t.actualToDate} /></td>
      <td className={clsx("text-right tabular-nums", strong && "font-semibold")}><Gap value={t.gap} group={group} /></td>
      {laterYears.map((y) => <td key={y} className={clsx("text-right tabular-nums text-muted", strong && "font-semibold")}><Money value={t.later[y]} /></td>)}
    </>
  );
  return (
    <div className="space-y-6">
      <Statement label={`Capacité d'épargne ${Y} · réel à ${upTo}`} value={c.actualToDate} tone={c.actualToDate != null && c.actualToDate < 0 ? "negative" : undefined}
        tip="Revenus saisis − charges saisies des mois complets, comparés aux objectifs mensuels du plan enregistré."
        aside={[{ label: "Plan à date", value: c.planToDate }, { label: `Plan ${Y}`, value: c.plan }]}
        explain={c.gap == null ? undefined : <>Écart à date <Gap value={c.gap} group="capacity" /></>} />
      <div className="overflow-auto border-y border-line">
        <table className="plan-grid w-full text-small border-separate border-spacing-0" aria-label={`Plan ${Y} et réel`}>
          <thead>
            <tr>
              <th scope="col" className="plan-grid-head plan-grid-first text-left">Ligne</th>
              <th scope="col" className="plan-grid-head text-right">Plan {Y}</th>
              <th scope="col" className="plan-grid-head text-right">Plan à {upTo}</th>
              <th scope="col" className="plan-grid-head text-right is-plan">Réel à {upTo}</th>
              <th scope="col" className="plan-grid-head text-right">Écart</th>
              {laterYears.map((y) => <th key={y} scope="col" className="plan-grid-head text-right">Plan {y}</th>)}
            </tr>
          </thead>
          <tbody>
            {GROUPS.filter((g) => track.rows.some((r) => r.group === g)).map((g) => (
              <Rows key={g} g={g} track={track} cells={cells} />
            ))}
            <tr className="plan-grid-group is-capacity">
              <th scope="row" className="plan-grid-first text-left font-semibold text-ink">Capacité d&apos;épargne</th>
              {cells(c, "capacity", true)}
            </tr>
          </tbody>
        </table>
      </div>
      {track.rows.some((r) => r.prorated) && <p className="text-caption text-muted">≈ plan à date au prorata (12ᵉ du montant annuel) : objectifs mensuels absents de la version.</p>}
    </div>
  );
}

function Rows({ g, track, cells }: { g: Group; track: Track; cells: (t: TrackTotals, group: Group | "capacity", strong?: boolean) => React.ReactNode }) {
  return (
    <>
      <tr className="plan-grid-group">
        <th scope="row" className="plan-grid-first text-left font-semibold text-ink">{GROUP_LABEL[g]}</th>
        {cells(track.groups[g], g, true)}
      </tr>
      {track.rows.filter((r) => r.group === g).map((r) => (
        <tr key={r.key} className="plan-grid-line">
          <th scope="row" className="plan-grid-first text-left font-normal"><span className="block truncate pl-4 text-ink" title={r.label}>{r.label}{r.prorated && <span className="text-muted"> ≈</span>}</span></th>
          {cells(r, g)}
        </tr>
      ))}
    </>
  );
}
