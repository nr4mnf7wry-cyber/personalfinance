"use client";
// « Plan vs réel » d'une période (Ce mois) : plan (répartition mensuelle de la version active), réel et écart par groupe,
// puis la capacité d'épargne. Présentation seulement : chiffres de lib/plan/planVersions (planMonth, entriesActualGroups).
import Link from "next/link";
import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import type { Group } from "@/lib/fplan/types";
import { GROUP_LABEL, type PlanVsActualRow } from "@/lib/plan/planVersions";

const LABEL: Record<Group | "capacity", string> = { ...GROUP_LABEL, capacity: "Capacité d'épargne" };

export default function PlanVsActual({ rows, title, version, incomplete }: { rows: PlanVsActualRow[]; title: string; version: string; incomplete?: boolean }) {
  return (
    <section aria-label={title} className="space-y-2 border-t border-line pt-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-h3">{title}<InfoTip text="Plan : répartition mensuelle de la version active du plan annuel. Réel : saisies du mois (mois en cours : à ce jour). Écart = réel − plan." /></h2>
        <Link href="/plan/annuel" className="text-caption text-muted hover:text-ink">{version}</Link>
      </div>
      <table className="w-full text-sm tabular-nums">
        <thead><tr className="text-caption text-muted"><th scope="col" className="text-left font-normal py-1"><span className="sr-only">Groupe</span></th><th scope="col" className="text-right font-normal">Plan</th><th scope="col" className="text-right font-normal">Réel</th><th scope="col" className="text-right font-normal">Écart</th></tr></thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.key} className={r.key === "capacity" ? "font-medium" : ""}>
              <th scope="row" className="text-left font-normal py-1.5">{LABEL[r.key]}</th>
              <td className="text-right">{r.plan == null ? "—" : <Amount value={r.plan} digits={0} />}</td>
              <td className="text-right">{r.actual == null ? "—" : <Amount value={r.actual} digits={0} />}</td>
              <td className={`text-right ${r.adverse ? "text-warning" : "text-muted"}`}>{r.delta == null ? "—" : <>{r.delta > 0 ? "+" : ""}<Amount value={r.delta} digits={0} /></>}</td>
            </tr>))}
        </tbody>
      </table>
      {incomplete && <p className="text-caption text-muted">Plan incomplet pour ce mois (lignes sans répartition).</p>}
    </section>
  );
}
