"use client";
import { useMemo, useState } from "react";
import { Note } from "@/components/help/Help";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { fieldBase } from "@/components/ui/Field";
import { allocate, driftFromTarget, concentrations } from "@/lib/finance/allocation";
import { concentrationPct } from "@/lib/finance/employerEquity";
import { ruleConfig } from "@/lib/finance/insightsEngine";
import { TYPE_LABEL, InstrumentType, HoldingValue } from "@/lib/finance/valuation";
import { num } from "@/lib/format";
import type { Preferences } from "@/lib/hooks/usePreferences";
import { msg } from "@/lib/i18n/investments";
import { CATEGORICAL_PALETTE, UNKNOWN, EMPLOYER } from "@/lib/theme";

const DIMS = [
  { id: "assetClass", label: msg("investments.allocationPanel.classe_d_actifs") },
  { id: "type", label: msg("investments.allocationPanel.type_d_instrument") },
  { id: "region", label: msg("investments.stepSituation.region") },
  { id: "currency", label: msg("investments.privateInvestments.devise") },
  { id: "sector", label: msg("investments.allocationPanel.secteur") },
] as const;
const CLASS_LABEL: Record<string, string> = { equity: "Actions", bond: "Obligations", mixed: "Mixte", real_estate: "Immobilier", cash: "Liquidités", other: "Autre" };

const colorOf = (bucket: string, i: number) => bucket === "Non renseigné" ? UNKNOWN : bucket === "Actions de l'employeur" ? EMPLOYER : CATEGORICAL_PALETTE[i % CATEGORICAL_PALETTE.length];

/** Indicateur de concentration : part des actions de l'employeur (seuil = règle de signal « Concentration sur l'employeur »). */
export function EmployerConcentration({ s, valuedTotal, prefs }: { s: any; valuedTotal: number | null; prefs: Preferences }) {
  const t = ruleConfig("employer_concentration", prefs.insightRules as any).threshold ?? 10;
  // ÷ patrimoine net en valeur de marché, hors lots non acquis, à la même date (indépendant de la base choisie)
  const ofWealth = s.employerShareOfNetWorth ?? null;
  const ofPortfolio = concentrationPct(s.employer.vestedValue, valuedTotal);
  const over = ofWealth != null && ofWealth > t;
  return (
    <div className={`mt-4 rounded-lg px-3 py-2.5 text-sm ${over ? "bg-warning-soft border border-warning-line" : "bg-gray-50"}`}>
      <p className={over ? "text-warning font-medium" : "text-ink"}>
        Actions de l'employeur : {ofPortfolio == null ? "—" : `${num(ofPortfolio, 1)} %`} du portefeuille coté · {ofWealth == null ? "—" : `${num(ofWealth, 1)} %`} du patrimoine net
      </p>
      <Note>Seuil d'alerte : {t} % du patrimoine net. Votre revenu et ce placement dépendent de la même entreprise.</Note>
    </div>
  );
}

export default function AllocationPanel({ snapshot: s, items, prefs, update }: { snapshot: any; items: HoldingValue[]; prefs: Preferences; update: (p: Preferences) => void }) {
  const [dim, setDim] = useState<(typeof DIMS)[number]["id"]>("assetClass");
  const [editTargets, setEditTargets] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const threshold = prefs.concentrationThreshold ?? 20;
  const instOf = (id: string) => s.instruments.find((i: any) => i.id === id);
  const valued = items.filter((i) => i.valueEur != null) as (HoldingValue & { valueEur: number })[];

  const employerIds: Set<string> = s.employer?.instrumentIds ?? new Set();
  const bucketOf = (key: string, d: string, separateEmployer = false) => {
    const i = instOf(key);
    // Les actions de l'employeur forment un groupe à part (même entreprise que votre salaire)
    if (separateEmployer && employerIds.has(key)) return "Actions de l'employeur";
    if (d === "type") return TYPE_LABEL[(i?.type ?? "unclassified") as InstrumentType];
    if (d === "currency") return i?.currency ?? "—";
    if (d === "assetClass") return i?.assetClass ? CLASS_LABEL[i.assetClass] ?? i.assetClass : "Non renseigné";
    return (i as any)?.[d] || "Non renseigné";
  };
  const rows = useMemo(() => allocate(valued.map((v) => ({ key: v.key, valueEur: v.valueEur, bucket: bucketOf(v.key, dim, dim === "assetClass" || dim === "type") }))), [valued, dim, s.instruments]); // eslint-disable-line react-hooks/exhaustive-deps
  const classRows = useMemo(() => allocate(valued.map((v) => ({ key: v.key, valueEur: v.valueEur, bucket: bucketOf(v.key, "assetClass") }))), [valued, s.instruments]); // eslint-disable-line react-hooks/exhaustive-deps
  const targets = prefs.targetAllocation ?? {};
  const drift = Object.keys(targets).length ? driftFromTarget(classRows, targets) : [];
  const conc = concentrations(valued.map((v) => ({ key: v.key, valueEur: v.valueEur })), threshold);
  const unknown = rows.find((r) => r.bucket === "Non renseigné");
  const sumDraft = Object.values(draft).reduce((x, v) => x + (Number(v) || 0), 0);

  return (
    <div className="space-y-10">
      <section aria-labelledby="h-alloc">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 id="h-alloc" className="text-base font-semibold">{msg("investments.allocationPanel.repartition")}</h2>
          <select aria-label={msg("investments.allocationPanel.dimension")} className={`${fieldBase} px-3 py-1.5`} value={dim} onChange={(e) => setDim(e.target.value as any)}>
            {DIMS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </div>
        <div className="card p-5">
          <div className="h-2.5 rounded-full overflow-hidden flex bg-gray-100" aria-hidden="true">
            {rows.map((r, i) => <div key={r.bucket} style={{ width: `${r.pct}%`, background: colorOf(r.bucket, i) }} />)}
          </div>
          <ul className="mt-4 divide-y divide-line text-sm">
            {rows.map((r, i) => (
              <li key={r.bucket} className="flex items-center justify-between py-2 gap-3">
                <span className="flex items-center gap-2 min-w-0"><span aria-hidden="true" className="w-2 h-2 rounded-full shrink-0" style={{ background: colorOf(r.bucket, i) }} /><span className="truncate">{r.bucket}</span></span>
                <span className="tabular-nums text-muted whitespace-nowrap"><Amount value={r.value} /> · {num(r.pct, 1)} %</span>
              </li>
            ))}
          </ul>
          {unknown && <p className="text-small text-muted">{num(unknown.pct, 0)} % de la valeur n'est pas encore classée : complétez les instruments dans l'onglet Positions.</p>}
          {items.length > valued.length && <p className="text-xs text-muted mt-1">{msg("investments.allocationPanel.positions_sans_prix_exclues")}</p>}
          {employerIds.size > 0 && <EmployerConcentration s={s} valuedTotal={valued.reduce((a, v) => a + v.valueEur, 0)} prefs={prefs} />}
        </div>
      </section>

      <section aria-labelledby="h-target">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 id="h-target" className="text-base font-semibold">{msg("investments.allocationPanel.allocation_cible_par_classe")}</h2>
          <Button variant="ghost" onClick={() => { setDraft(Object.fromEntries(Object.entries(CLASS_LABEL).map(([k, l]) => [l, String(targets[l] ?? "")]))); setEditTargets((x) => !x); }}>{editTargets ? "Annuler" : "Définir la cible"}</Button>
        </div>
        {editTargets ? (
          <div className="card p-5">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {Object.values(CLASS_LABEL).map((l) => (
                <label key={l} className="block"><span className="text-xs text-muted">{l} (%)</span>
                  <input type="number" min="0" max="100" className={`${fieldBase} mt-1 w-full px-2.5 py-1.5`} value={draft[l] ?? ""} onChange={(e) => setDraft({ ...draft, [l]: e.target.value })} /></label>
              ))}
            </div>
            <p className={`text-xs mt-3 ${Math.abs(sumDraft - 100) < 0.01 ? "text-positive" : "text-warning"}`}>Total : {num(sumDraft, 0)} % {Math.abs(sumDraft - 100) >= 0.01 && "— doit faire 100 %"}</p>
            <Button className="mt-3" variant="primary" disabled={Math.abs(sumDraft - 100) >= 0.01} onClick={() => {
              update({ targetAllocation: Object.fromEntries(Object.entries(draft).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])) }); setEditTargets(false);
            }}>{msg("investments.estateClient.enregistrer")}</Button>
          </div>
        ) : drift.length === 0 ? <p className="text-sm text-muted">{msg("investments.allocationPanel.aucune_cible_definie")}</p> : (
          <ul className="card divide-y divide-line text-sm">
            {drift.map((d) => (
              <li key={d.bucket} className="px-4 sm:px-5 py-3 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 tabular-nums">
                <span className="font-medium col-span-2 sm:col-span-1">{d.bucket}</span>
                <span><span className="text-xs text-muted">{msg("investments.allocationPanel.actuel")}</span>{num(d.pct, 1)} %</span>
                <span><span className="text-xs text-muted">{msg("investments.allocationPanel.cible")}</span>{num(d.target, 0)} % <span className={`text-xs ${Math.abs(d.drift) >= 5 ? "text-warning" : "text-muted"}`}>({d.drift >= 0 ? "+" : "−"}{num(Math.abs(d.drift), 1)} pt)</span></span>
                <span className="text-xs text-muted sm:text-right">{Math.abs(d.rebalance) < 1 ? "à l'équilibre" : <>{d.rebalance > 0 ? "manque " : "excédent "}<Amount value={Math.abs(d.rebalance)} /></>}</span>
              </li>
            ))}
          </ul>
        )}
        {drift.length > 0 && <Note>Écart purement arithmétique entre la répartition actuelle et votre cible. Un rééquilibrage peut aussi se faire via les prochains versements ; tenez compte des frais et de la fiscalité. Ce n'est pas un conseil.</Note>}
      </section>

      <section aria-labelledby="h-conc">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 id="h-conc" className="text-base font-semibold">{msg("investments.allocationPanel.concentration")}</h2>
          <label className="text-xs text-muted flex items-center gap-2">{msg("investments.allocationPanel.seuil_d_alerte")}
            <input type="number" min="1" max="100" className={`${fieldBase} w-16 px-2 py-1`} value={threshold}
              onChange={(e) => { const v = Number(e.target.value); if (v >= 1 && v <= 100) update({ concentrationThreshold: v }); }} /> %</label>
        </div>
        {conc.length === 0 ? <p className="text-sm text-muted">Aucune position au-dessus de {threshold} % du portefeuille.</p> : (
          <ul className="space-y-2">
            {conc.map((c) => (
              <li key={c.key} className="text-sm border border-warning-line bg-warning-soft text-warning rounded-lg px-4 py-2">
                <strong>{instOf(c.key)?.name ?? c.key}</strong> représente {num(c.pct, 1)} % du portefeuille coté (seuil : {threshold} %).
                {(instOf(c.key)?.type === "etf" || instOf(c.key)?.type === "fund") && " C'est un fonds diversifié : la concentration réelle par émetteur peut être plus faible."}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
