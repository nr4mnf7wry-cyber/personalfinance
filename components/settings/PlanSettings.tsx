"use client";
// Paramètres › Hypothèses de planification : toutes les hypothèses du plan pluriannuel, versionnées par année de plan.
// Les hypothèses de placement (rendements, volatilité, inflation) sont celles, PARTAGÉES, de la Projection : non dupliquées ici.
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import PlanAllocation from "@/components/settings/PlanAllocation";
import PlanDrivers from "@/components/settings/PlanDrivers";
import { MonthSelect, OptNumber } from "@/components/settings/PlanInputs";
import Button from "@/components/ui/Button";
import { fieldBase } from "@/components/ui/Field";
import InfoTip from "@/components/ui/InfoTip";
import Segmented from "@/components/ui/Segmented";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import type { PlanSettingsData } from "@/lib/fplan/settingsSchema";
import { usePlanSettings } from "@/lib/hooks/usePlanSettings";

// Chargé à la demande : lit le patrimoine (moyenne d'épargne) comme la Projection
const SharedAssumptions = dynamic(() => import("@/components/settings/PlanSharedAssumptions"), { ssr: false, loading: () => <PageSkeleton rows={3} /> });

type Method = PlanSettingsData["defaultMethod"]["revenus"];
const METHODS: [Method, string][] = [["schedule", "Échéancier"], ["seasonal", "Saisonnier"], ["run_rate", "Rythme récent"], ["last_year", "Comme l'an dernier"], ["manual", "Manuel"]];
const ROW_TYPES: [keyof PlanSettingsData["defaultMethod"], string][] = [["salary", "Salaire"], ["revenus", "Autres revenus"], ["fixes", "Charges fixes"], ["variables", "Charges variables"], ["projets", "Projets"]];
const sel = `${fieldBase} px-2 py-1`;

function Head({ title, tip }: { title: string; tip?: string }) {
  return <div className="form-section-head"><h2 className="text-sm font-semibold text-ink">{title}{tip && <InfoTip text={tip} />}</h2></div>;
}
function Line({ label, tip, children }: { label: string; tip?: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3 text-small"><span className="w-48 text-ink">{label}{tip && <InfoTip text={tip} />}</span>{children}</div>;
}

export default function PlanSettings({ now = new Date() }: { now?: Date }) {
  const first = now.getFullYear() + 1;
  const [planYear, setPlanYear] = useState(first);
  const p = usePlanSettings(planYear);
  const yearTabs = [first - 1, first, first + 1].map((y) => ({ id: String(y), label: `Plan ${y}` }));

  return (
    <div className="max-w-4xl border-b border-line">
      <div className="flex flex-wrap items-center gap-3 pb-4">
        <Segmented label="Année du plan" items={yearTabs} value={String(planYear)} onChange={(v) => setPlanYear(Number(v))} />
        {p.settings?.origin === "default" && <span className="text-caption text-muted">Valeurs par défaut</span>}
        {p.settings?.origin === "inherited" && <span className="text-caption text-muted">Reprises du plan {p.settings.inheritedFrom}</span>}
      </div>
      {p.error ? <ErrorState message="Hypothèses indisponibles." onRetry={p.reload} />
        : !p.ready || !p.settings || !p.drivers ? <PageSkeleton rows={6} />
        : <Body p={p} planYear={planYear} />}
    </div>
  );
}

function Body({ p, planYear }: { p: ReturnType<typeof usePlanSettings>; planYear: number }) {
  const s = p.settings!.settings;
  const years = Array.from({ length: s.horizon }, (_, i) => planYear + i);
  const [showShared, setShowShared] = useState(false);
  return (
    <>
      <section className="form-section">
        <Head title="Horizon et calendrier" />
        <div className="space-y-3">
          <Line label="Horizon">
            <select aria-label="Horizon (années)" className={sel} value={s.horizon} onChange={(e) => p.update({ horizon: Number(e.target.value) })}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} an{n > 1 ? "s" : ""}</option>)}
            </select>
          </Line>
          <Line label="Préparation du plan" tip="Mois du rappel « Préparer le plan »."><MonthSelect label="Mois de préparation du plan" value={s.planningMonth} onChange={(m) => m && p.update({ planningMonth: m })} /></Line>
          <Line label="Arrondi des chiffres du plan" tip="Jamais appliqué aux montants réels.">
            <select aria-label="Arrondi" className={sel} value={s.roundTo} onChange={(e) => p.update({ roundTo: Number(e.target.value) })}>
              {[0, 1, 10, 50, 100].map((n) => <option key={n} value={n}>{n === 0 ? "Aucun" : `${n} €`}</option>)}
            </select>
          </Line>
        </div>
      </section>

      <section className="form-section">
        <Head title="Atterrissage" tip="Estimation des mois restants de l'année en cours." />
        <div className="space-y-3">
          {ROW_TYPES.map(([k, label]) => (
            <Line key={k} label={label}>
              <select aria-label={`Méthode par défaut : ${label}`} className={sel} value={s.defaultMethod[k]} onChange={(e) => p.update({ defaultMethod: { [k]: e.target.value as Method } })}>
                {METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Line>
          ))}
          <Line label="Rythme récent" tip="Moyenne des n derniers mois complets."><OptNumber label="Mois pour le rythme récent" value={s.runRateMonths} min={1} max={24} unit="mois" onCommit={(v) => v != null && p.update({ runRateMonths: Math.round(v) })} /></Line>
          <Line label="Mois incomplets">
            <select aria-label="Mois incomplets" className={sel} value={s.incompleteMonths} onChange={(e) => p.update({ incompleteMonths: e.target.value as PlanSettingsData["incompleteMonths"] })}>
              <option value="exclude">Exclus des moyennes</option><option value="flag_only">Signalés seulement</option>
            </select>
          </Line>
          <Line label="Saisonnalité">
            <input type="checkbox" aria-label="Saisonnalité" className="w-4 h-4 accent-[var(--accent)]" checked={s.seasonality} onChange={(e) => p.update({ seasonality: e.target.checked })} />
            {s.seasonality && (
              <select aria-label="Année de référence de la saisonnalité" className={sel} value={s.seasonalityRefYear ?? ""} onChange={(e) => p.update({ seasonalityRefYear: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Année précédente</option>
                {[planYear - 2, planYear - 3, planYear - 4].map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            )}
          </Line>
        </div>
      </section>

      <PlanDrivers data={p.drivers!} years={years} onSave={p.saveDrivers} />
      <PlanAllocation a={s.allocation} pension={p.settings!.pension} onChange={(a) => p.update({ allocation: a })} />

      <section className="form-section">
        <Head title="Placements" tip="Rendements, volatilité et inflation : hypothèses partagées avec la Projection et les objectifs." />
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" aria-expanded={showShared} onClick={() => setShowShared((v) => !v)}>{showShared ? "Masquer" : "Afficher les hypothèses partagées"}</Button>
            <Link href="/plan/projection" className="text-small underline underline-offset-2 text-muted hover:text-ink self-center">Projection</Link>
          </div>
          {showShared && <SharedAssumptions />}
        </div>
      </section>
    </>
  );
}
