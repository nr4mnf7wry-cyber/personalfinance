"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Note } from "@/components/help/Help";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import Masked from "@/components/ui/Masked";
import { msg } from "@/lib/i18n/tax";
import type { Opportunity } from "@/lib/tax/opportunities";

type Opp = Opportunity & { userStatus?: string | null };
const STATUS: Record<string, { label: string; cls: string }> = {
  available: { label: msg("tax.taxOpportunities.disponible"), cls: "bg-positive-soft text-positive" }, partial: { label: msg("tax.taxOpportunities.partiellement_utilisee"), cls: "bg-cream text-accent-strong" },
  used: { label: msg("tax.taxOpportunities.utilisee"), cls: "bg-gray-100 text-gray-600" }, na: { label: msg("tax.taxOpportunities.non_applicable"), cls: "bg-gray-100 text-gray-600" },
  done: { label: msg("tax.taxOpportunities.fait"), cls: "bg-gray-100 text-gray-600" }, ignored: { label: msg("tax.taxOpportunities.ignoree"), cls: "bg-gray-100 text-gray-600" },
};

export function OpportunityCard({ o, compact, onState, onSimulate }: { o: Opp; compact?: boolean; onState?: (s: "done" | "ignored" | null) => void; onSimulate?: () => void }) {
  const st = STATUS[o.userStatus ?? o.status];
  return (
    <article className={`card p-4 flex flex-col gap-2 ${o.userStatus ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded px-1.5 py-0.5 text-caption ${st.cls}`}>{st.label}</span>
        {o.deadline && <span className="rounded px-1.5 py-0.5 text-caption bg-warning-soft text-warning">Échéance : {o.deadline}</span>}
        {o.discussion && <span className="rounded px-1.5 py-0.5 text-caption bg-info-soft text-info">{msg("tax.taxOpportunities.a_discuter")}</span>}
      </div>
      <h3 className="text-small font-semibold text-ink">{o.title}</h3>
      <p className="text-h2 tabular-nums text-ink">
        {o.saving == null ? <span className="text-small font-normal text-muted">{msg("tax.taxOpportunities.economie_non_chiffree")}</span> : o.saving > 0 ? <>≈ <Amount value={o.saving} digits={0} /> <span className="text-caption font-normal text-muted">{msg("tax.taxOpportunities.d_impot_en_moins")}</span></> : <span className="text-small font-normal text-muted">{msg("tax.taxOpportunities.rien_de_plus_a")}</span>}
      </p>
      {!compact && <p className="text-small text-muted"><Masked text={o.description} /></p>}
      {!compact && o.netEffect && <p className="text-caption text-muted"><strong className="text-ink font-medium">Effet net :</strong> <Masked text={o.netEffect} /></p>}
      {!compact && o.conditions.length > 0 && (
        <details className="text-caption"><summary className="cursor-pointer text-muted">{msg("tax.taxOpportunities.conditions_et_points_d")}</summary>
          <ul className="list-disc pl-4 mt-1 space-y-0.5 text-muted">{o.conditions.map((c, i) => <li key={i}><Masked text={c} /></li>)}</ul>
        </details>
      )}
      {!compact && (
        <div className="flex flex-wrap gap-2 mt-auto pt-1">
          {onSimulate && o.simulate && <Button size="sm" variant="secondary" onClick={onSimulate}>{msg("tax.taxOpportunities.simuler")}</Button>}
          {o.link && <Link href={o.link.href} className="text-small text-accent-strong underline-offset-2 hover:underline self-center">{o.link.label} →</Link>}
          {onState && (o.userStatus
            ? <Button size="sm" variant="ghost" onClick={() => onState(null)}>{msg("tax.taxOpportunities.retablir")}</Button>
            : <><Button size="sm" variant="ghost" onClick={() => onState("done")}>{msg("tax.taxOpportunities.marquer_comme_fait")}</Button><Button size="sm" variant="ghost" onClick={() => onState("ignored")}>{msg("tax.taxOpportunities.ignorer")}</Button></>)}
        </div>
      )}
    </article>
  );
}

export default function TaxOpportunities({ t, year }: { t: TaxSheet; year: number }) {
  const router = useRouter();
  const list = t.opportunities as Opp[];
  const total = list.filter((o) => !o.userStatus && o.status !== "used").reduce((a, o) => a + (o.saving ?? 0), 0);
  const simulate = (o: Opp) => {
    const q = new URLSearchParams({ vue: "scenarios", annee: String(year) });
    if (o.simulate?.pensionExtra) { q.set("type", "pension"); q.set("montant", String(Math.round(o.simulate.pensionExtra))); }
    router.replace(`/patrimoine/fiscalite?${q.toString()}`, { scroll: false });
  };
  return (
    <div className="space-y-6">
      <Note>Optimisations légales et courantes uniquement. Chaque économie est calculée par le moteur sur votre profil (avec / sans) ; elle reste une estimation. Classement : économie × facilité de mise en œuvre.</Note>
      <p className="text-small">Économies encore possibles (somme indicative, certaines s'excluent) : <strong className="tabular-nums"><Amount value={total} digits={0} /></strong></p>
      {list.length ? (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {list.map((o) => <OpportunityCard key={o.key} o={o} onState={(s) => t.setOppState(o.key, s)} onSimulate={o.simulate?.pensionExtra ? () => simulate(o) : undefined} />)}
        </div>
      ) : <p className="text-small text-muted">{msg("tax.taxOpportunities.aucune_opportunite_detectee_completez")}</p>}
    </div>
  );
}
