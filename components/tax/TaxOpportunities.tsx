"use client";

import Masked from "@/components/ui/Masked";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Money } from "@/components/BlurToggle";
import Button from "@/components/ui/Button";
import type { Opportunity } from "@/lib/taxOpportunities";
import type { TaxSheet } from "./useTaxSheet";

type Opp = Opportunity & { userStatus?: string | null };
const STATUS: Record<string, { label: string; cls: string }> = {
  available: { label: "Disponible", cls: "bg-positive-soft text-positive" }, partial: { label: "Partiellement utilisée", cls: "bg-cream text-accent-strong" },
  used: { label: "Utilisée", cls: "bg-gray-100 text-gray-600" }, na: { label: "Non applicable", cls: "bg-gray-100 text-gray-600" },
  done: { label: "Fait", cls: "bg-gray-100 text-gray-600" }, ignored: { label: "Ignorée", cls: "bg-gray-100 text-gray-600" },
};

export function OpportunityCard({ o, compact, onState, onSimulate }: { o: Opp; compact?: boolean; onState?: (s: "done" | "ignored" | null) => void; onSimulate?: () => void }) {
  const st = STATUS[o.userStatus ?? o.status];
  return (
    <article className={`card p-4 flex flex-col gap-2 ${o.userStatus ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded px-1.5 py-0.5 text-caption ${st.cls}`}>{st.label}</span>
        {o.deadline && <span className="rounded px-1.5 py-0.5 text-caption bg-warning-soft text-warning">Échéance : {o.deadline}</span>}
        {o.discussion && <span className="rounded px-1.5 py-0.5 text-caption bg-info-soft text-info">À discuter</span>}
      </div>
      <h3 className="text-small font-semibold text-ink">{o.title}</h3>
      <p className="text-h2 tabular-nums text-ink">
        {o.saving == null ? <span className="text-small font-normal text-muted">Économie non chiffrée</span> : o.saving > 0 ? <>≈ <Money value={o.saving} digits={0} /> <span className="text-caption font-normal text-muted">d'impôt en moins</span></> : <span className="text-small font-normal text-muted">Rien de plus à gagner</span>}
      </p>
      <p className="text-small text-muted"><Masked text={o.description} /></p>
      {o.netEffect && <p className="text-caption text-muted"><strong className="text-ink font-medium">Effet net :</strong> <Masked text={o.netEffect} /></p>}
      {!compact && o.conditions.length > 0 && (
        <details className="text-caption"><summary className="cursor-pointer text-muted">Conditions et points d'attention</summary>
          <ul className="list-disc pl-4 mt-1 space-y-0.5 text-muted">{o.conditions.map((c, i) => <li key={i}><Masked text={c} /></li>)}</ul>
        </details>
      )}
      {!compact && (
        <div className="flex flex-wrap gap-2 mt-auto pt-1">
          {onSimulate && o.simulate && <Button size="sm" variant="secondary" onClick={onSimulate}>Simuler</Button>}
          {o.link && <Link href={o.link.href} className="text-small text-accent-strong underline-offset-2 hover:underline self-center">{o.link.label} →</Link>}
          {onState && (o.userStatus
            ? <Button size="sm" variant="ghost" onClick={() => onState(null)}>Rétablir</Button>
            : <><Button size="sm" variant="ghost" onClick={() => onState("done")}>Marquer comme fait</Button><Button size="sm" variant="ghost" onClick={() => onState("ignored")}>Ignorer</Button></>)}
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
    router.replace(`/projeter/fiscalite?${q.toString()}`, { scroll: false });
  };
  return (
    <div className="space-y-6">
      <p className="text-caption text-muted">Optimisations légales et courantes uniquement. Chaque économie est calculée par le moteur sur votre profil (avec / sans) ; elle reste une estimation. Classement : économie × facilité de mise en œuvre.</p>
      <p className="text-small">Économies encore possibles (somme indicative, certaines s'excluent) : <strong className="tabular-nums"><Money value={total} digits={0} /></strong></p>
      {list.length ? (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {list.map((o) => <OpportunityCard key={o.key} o={o} onState={(s) => t.setOppState(o.key, s)} onSimulate={o.simulate?.pensionExtra ? () => simulate(o) : undefined} />)}
        </div>
      ) : <p className="text-small text-muted">Aucune opportunité détectée. Complétez le profil fiscal pour une analyse plus fine.</p>}
    </div>
  );
}
