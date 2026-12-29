"use client";
// Règles d'allocation de la capacité d'épargne : réserve (mois de charges fixes), ordre, épargne-pension (Fiscalité), remboursement anticipé.
import { OptNumber } from "@/components/settings/PlanInputs";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import InfoTip from "@/components/ui/InfoTip";
import StatusBadge from "@/components/ui/StatusBadge";
import { formatDate } from "@/lib/format";
import type { PensionDefault, PlanSettingsData } from "@/lib/fplan/settingsSchema";

type Alloc = PlanSettingsData["allocation"];
type Step = Alloc["order"][number];
const STEP_LABEL: Record<Step, string> = { reserve: "Réserve de sécurité", pension: "Épargne-pension", goals: "Objectifs et projets", investments: "Placements", prepayment: "Remboursement anticipé" };
const ALL_STEPS = Object.keys(STEP_LABEL) as Step[];

export default function PlanAllocation({ a, pension, onChange }: { a: Alloc; pension?: PensionDefault; onChange: (p: Partial<Alloc>) => void }) {
  const move = (i: number, d: -1 | 1) => { const o = a.order.slice(); [o[i], o[i + d]] = [o[i + d], o[i]]; onChange({ order: o }); };
  const missing = ALL_STEPS.filter((s) => !a.order.includes(s));
  return (
    <section className="form-section">
      <div className="form-section-head"><h2 className="text-sm font-semibold text-ink">Allocation</h2></div>
      <div className="space-y-5">
        <label className="flex flex-wrap items-center gap-3 text-small">
          <span className="w-48 text-ink">Réserve de sécurité<InfoTip text="En mois de charges fixes." /></span>
          <OptNumber label="Réserve de sécurité (mois de charges fixes)" value={a.reserveMonths} min={0} max={60} unit="mois" placeholder="à compléter" onCommit={(v) => onChange({ reserveMonths: v })} />
          {a.reserveMonths == null && <StatusBadge status="missing" />}
        </label>

        <div className="space-y-1">
          <span className="block text-small text-ink">Ordre</span>
          <ol className="divide-y divide-line border-y border-line max-w-md">
            {a.order.map((s, i) => (
              <li key={s} className="flex items-center justify-between py-1.5 text-small">
                <span><span className="tabular-nums text-muted mr-2">{i + 1}.</span>{STEP_LABEL[s]}</span>
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" aria-label={`Monter ${STEP_LABEL[s]}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</Button>
                  <Button size="sm" variant="ghost" aria-label={`Descendre ${STEP_LABEL[s]}`} disabled={i === a.order.length - 1} onClick={() => move(i, 1)}>↓</Button>
                  <Button size="sm" variant="ghost" aria-label={`Retirer ${STEP_LABEL[s]}`} onClick={() => onChange({ order: a.order.filter((x) => x !== s) })}>×</Button>
                </span>
              </li>
            ))}
          </ol>
          {missing.length > 0 && <div className="flex flex-wrap gap-2 pt-1">{missing.map((s) => <Button key={s} size="sm" variant="ghost" onClick={() => onChange({ order: [...a.order, s] })}>+ {STEP_LABEL[s]}</Button>)}</div>}
        </div>

        <div className="space-y-1">
          <div className="w-56"><CurrencyInput quiet label="Épargne-pension par an" value={a.pensionAmount} min={0} onChange={(v) => onChange({ pensionAmount: v })} /></div>
          <PensionSource pension={pension} used={a.pensionAmount == null} />
        </div>
        <div className="w-56"><CurrencyInput quiet label="Remboursement anticipé par an" value={a.prepayment} min={0} onChange={(v) => onChange({ prepayment: v })} /></div>
      </div>
    </section>
  );
}

function PensionSource({ pension, used }: { pension?: PensionDefault; used: boolean }) {
  if (!pension) return null;
  if (!pension.ok) return <p className="text-caption text-muted">{used && <StatusBadge status="missing" className="mr-1" />}Fiscalité : {pension.reason}</p>;
  return (
    <p className="text-caption text-muted">
      {used ? "Vide : " : "Fiscalité : "}plafond {pension.regime} % <Amount value={pension.value} digits={0} /> ({pension.incomeYear})
      {!pension.verified && <StatusBadge status="check" className="ml-1" />}
      {" · "}<a href={pension.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">{pension.sourceLabel}</a>
      {pension.checkedAt && ` · vérifié le ${formatDate(pension.checkedAt)}`}
    </p>
  );
}
