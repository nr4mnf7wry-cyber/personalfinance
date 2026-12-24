"use client";
// Hypothèses du Plan — le seul endroit où on les modifie (Projection, et en tiroir depuis Objectifs).
// Toute modification se répercute sur les objectifs, la projection et la vue d'ensemble.
import { useEffect, useState } from "react";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { fieldBase } from "@/components/ui/Field";
import InfoTip from "@/components/ui/InfoTip";
import Segmented from "@/components/ui/Segmented";
import StatusBadge from "@/components/ui/StatusBadge";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { ASSET_LABEL, type AssetKey } from "@/lib/finance/montecarlo";
import type { AssumptionsCtx } from "@/lib/hooks/useAssumptions";

const KEYS: AssetKey[] = ["equity", "bond", "cash", "real_estate"];
const num = `${fieldBase} w-20 px-2 py-1 text-right tabular-nums`;

function Pct({ value, onCommit, label, min = -20, max = 30, step = 0.1 }: { value: number; onCommit: (v: number) => void; label: string; min?: number; max?: number; step?: number }) {
  const [v, setV] = useState(String(value)); useEffect(() => setV(String(value)), [value]);
  const commit = () => { const n = Number(v.replace(",", ".")); if (Number.isFinite(n) && n >= min && n <= max && n !== value) onCommit(Math.round(n * 100) / 100); else setV(String(value)); };
  return <span className="inline-flex items-center gap-1"><input aria-label={label} inputMode="decimal" className={num} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} step={step} /><span className="text-muted text-small">%</span></span>;
}

export default function AssumptionsPanel({ a, compact = false }: { a: AssumptionsCtx; compact?: boolean }) {
  const auto = a.autoCapacity;
  return (
    <section aria-label="Hypothèses" className={compact ? "space-y-5" : "space-y-5 border-y border-line py-5"}>
      {!compact && <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-h3">Hypothèses <StatusBadge status="simulation" /></h2>
        {a.updatedAt && <span className="text-caption text-muted">Modifiées le {new Date(a.updatedAt).toLocaleDateString("fr-BE")}</span>}</div>}
      <p className="text-caption text-muted">Un seul jeu d'hypothèses pour vos objectifs, la projection et la vue d'ensemble. Ce sont des hypothèses, pas des prévisions.</p>

      <div className="space-y-2">
        <h3 className="text-sm font-medium">Capacité d'épargne mensuelle<InfoTip text="Par défaut : votre épargne réelle moyenne des 6 derniers mois complets (variation des soldes + argent investi net)." /></h3>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-48"><CurrencyInput label="Montant par mois" value={a.stored.savingsCapacity ?? a.savingsCapacity} onChange={(v) => a.save({ savingsCapacity: v })} /></div>
          {a.capacitySource === "saisie" && <Button size="sm" variant="ghost" onClick={() => a.reset(["savingsCapacity"])}>Revenir à la moyenne</Button>}
        </div>
        <p className="text-caption text-muted">
          {a.capacitySource === "saisie" ? "Montant choisi par vous. " : a.capacitySource === "moyenne" ? "Moyenne calculée. " : "Inconnue : "}
          {auto.value != null ? <>Épargne réelle moyenne : <Amount value={auto.value} digits={0} />/mois sur {auto.months} mois{auto.from && auto.to ? ` (${MONTH_SHORT[auto.from.month - 1]} ${auto.from.year} – ${MONTH_SHORT[auto.to.month - 1]} ${auto.to.year})` : ""}.</>
            : `${auto.months} mois complets avec soldes (3 requis) — confirmez vos soldes de fin de mois dans Saisie, ou indiquez un montant.`}
        </p>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-medium">Rendement et volatilité par classe d'actifs{a.isDefault.assets && <span className="ml-2 text-caption font-normal text-muted">valeurs par défaut (illustratives)</span>}</h3>
        <div className="overflow-x-auto"><table className="text-small">
          <thead><tr className="text-caption text-muted"><th scope="col" className="text-left font-normal pr-4">Classe</th><th scope="col" className="text-left font-normal pr-4">Rendement annuel</th><th scope="col" className="text-left font-normal">Volatilité</th></tr></thead>
          <tbody>{KEYS.map((k) => (
            <tr key={k}><th scope="row" className="text-left font-normal pr-4 py-1">{ASSET_LABEL[k]}</th>
              <td className="pr-4"><Pct label={`Rendement ${ASSET_LABEL[k]}`} value={a.assets[k].expectedReturnPct} onCommit={(v) => a.save({ assets: { ...(a.stored.assets ?? {}), [k]: { ...a.assets[k], expectedReturnPct: v } } })} /></td>
              <td><Pct label={`Volatilité ${ASSET_LABEL[k]}`} min={0} max={80} value={a.assets[k].volatilityPct} onCommit={(v) => a.save({ assets: { ...(a.stored.assets ?? {}), [k]: { ...a.assets[k], volatilityPct: v } } })} /></td></tr>))}
          </tbody>
        </table></div>
        {!a.isDefault.assets && <Button size="sm" variant="ghost" onClick={() => a.reset(["assets"])}>Valeurs par défaut</Button>}
      </div>

      <div className="flex flex-wrap gap-6">
        <label className="text-small space-y-1"><span className="block text-muted">Inflation{a.isDefault.inflation && " (par défaut)"}</span><Pct label="Inflation" min={-5} max={20} value={a.inflationPct} onCommit={(v) => a.save({ inflationPct: v })} /></label>
        <label className="text-small space-y-1"><span className="block text-muted">Hausse des salaires / an{a.isDefault.salary && " (par défaut)"}</span><Pct label="Hausse des salaires" min={-10} max={20} value={a.salaryGrowthPct} onCommit={(v) => a.save({ salaryGrowthPct: v })} /></label>
      </div>

      <div className="space-y-1">
        <h3 className="text-sm font-medium">Sources partagées entre objectifs<InfoTip text="Quand un compte ou un placement finance plusieurs objectifs : par priorité (le plus prioritaire se remplit d'abord) ou en parts fixes (%) choisies pour chaque objectif." /></h3>
        <Segmented label="Répartition des sources" value={a.allocationMode} onChange={(v) => a.save({ allocationMode: v })} items={[{ id: "priority", label: "Par priorité" }, { id: "fixed", label: "Parts fixes (%)" }] as const} />
      </div>
    </section>
  );
}
