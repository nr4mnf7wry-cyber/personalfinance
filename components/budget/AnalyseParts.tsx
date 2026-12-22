"use client";

import { useState } from "react";
import { JUDGMENT_STYLE, type RatioDef, type RatioKey } from "@/components/budget/RatioDefs";
import { Note } from "@/components/help/Help";
import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import { displayCategory } from "@/lib/budget/categoryNames";
import { judgeRatio, benchmarkOf } from "@/lib/finance/ratios";
import { formatPct, formatPt } from "@/lib/format";
import { type Preferences } from "@/lib/hooks/usePreferences";
import { msg } from "@/lib/i18n/budget";
import { VIZ, UNKNOWN } from "@/lib/theme";

export function PeriodLine({ label, showingCurrent, onShowCurrent }: { label: string; showingCurrent?: boolean; onShowCurrent?: () => void }) {
  const lastComplete = !showingCurrent && onShowCurrent;
  return (
    <p className="text-small text-muted flex flex-wrap items-center gap-2">
      <span className="font-medium text-ink">{label}</span>
      {lastComplete && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-caption">{msg("budget.analyseParts.dernier_mois_complet")}</span>}
      {showingCurrent && <span className="rounded bg-warning-soft text-warning px-1.5 py-0.5 text-caption">{msg("budget.analyseParts.mois_en_cours_incomplet")}</span>}
      {lastComplete && <button type="button" onClick={onShowCurrent} className="text-caption text-accent-strong hover:underline">{msg("budget.analyseParts.voir_le_mois_en")}</button>}
    </p>
  );
}

// Répartition des dépenses : barres horizontales triées, 8 postes + « Autres », catégories à 0 masquées par défaut.
// Une seule liste : montant, part du mois et écart à la moyenne des 3 mois précédents.
export function SpendingBars({ rows }: { rows: { category: string; amount: number; pct: number; avg3: number | null }[] }) {
  const [showZero, setShowZero] = useState(false);
  const [all, setAll] = useState(false);
  const active = rows.filter((r) => r.amount > 0);
  const zero = rows.filter((r) => r.amount <= 0);
  const top = all ? active : active.slice(0, 8);
  const rest = all ? [] : active.slice(8);
  const others = rest.length ? { category: `Autres (${rest.length})`, amount: rest.reduce((a, r) => a + r.amount, 0), pct: rest.reduce((a, r) => a + r.pct, 0), avg3: null as number | null, others: true } : null;
  const list = [...top, ...(others ? [others] : []), ...(showZero ? zero : [])];
  const max = Math.max(...list.map((r) => r.amount), 1);
  if (!active.length) return <section><h2 className="text-h2 text-ink">{msg("budget.analyseParts.repartition_des_depenses")}</h2><p className="text-small text-muted mt-2">{msg("budget.analyseParts.aucune_depense_saisie_pour")}</p></section>;
  return (
    <section aria-labelledby="h-spend">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="h-spend" className="text-h2 text-ink">{msg("budget.analyseParts.repartition_des_depenses_2")}<span className="text-caption font-normal text-muted">{msg("budget.analyseParts.ecart_vs_moy_3")}</span></h2>
        <div className="flex gap-4 text-caption">
          {zero.length > 0 && <label className="flex items-center gap-1.5 text-muted"><input type="checkbox" checked={showZero} onChange={(e) => setShowZero(e.target.checked)} /> Afficher les catégories à 0 ({zero.length})</label>}
        </div>
      </div>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {list.map((r) => {
          const diff = r.avg3 != null ? r.amount - r.avg3 : null;
          return (
            <li key={r.category} className="py-2.5 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(8rem,14rem)_minmax(0,1fr)_7rem_4rem_8rem] gap-x-4 gap-y-1 items-center text-small">
              <span className="truncate text-ink">{"others" in r ? <button type="button" className="text-accent-strong hover:underline" onClick={() => setAll(true)}>{r.category}</button> : displayCategory(r.category)}</span>
              <span className="text-right tabular-nums font-medium sm:order-3"><Amount value={r.amount} /></span>
              <span className="col-span-2 sm:col-span-1 sm:order-2 h-2 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
                <span className="block h-full rounded-full" style={{ width: `${(r.amount / max) * 100}%`, background: "others" in r ? UNKNOWN : VIZ[0] }} />
              </span>
              <span className="text-muted tabular-nums sm:order-4 sm:text-right">{formatPct(r.pct, 1)}</span>
              <span className={`tabular-nums text-right sm:order-5 ${diff == null || Math.abs(diff) < 1 ? "text-muted" : diff > 0 ? "text-negative" : "text-positive"}`}>
                {diff == null ? <span className="text-caption">—<span className="sr-only">{msg("budget.analyseParts.pas_de_moyenne")}</span></span> : Math.abs(diff) < 1 ? <span className="text-caption">=<span className="sr-only">{msg("budget.analyseParts.comme_d_habitude")}</span></span> : <>{diff > 0 ? "+" : "−"}<Amount value={Math.abs(diff)} digits={0} /></>}
              </span>
            </li>
          );
        })}
      </ul>
      {all && active.length > 8 && <button type="button" className="mt-2 text-caption text-muted hover:text-ink" onClick={() => setAll(false)}>{msg("budget.analyseParts.regrouper_les_petits_postes")}</button>}
    </section>
  );
}

// Un ratio : valeur, statut selon des seuils documentés, variation colorée selon qu'elle est favorable.
export function RatioRow({ def, value, compare, compareLabel, housingApplicable, hasIncome, overrides }: {
  def: RatioDef; value: number | null; compare: number | null; compareLabel: string; housingApplicable: boolean; hasIncome: boolean;
  overrides?: Preferences["ratioThresholds"];
}) {
  const b = def.isPct ? benchmarkOf(def.key, overrides) : null;
  const notApplicable = def.key === "housingRatio" && hasIncome && !housingApplicable;
  const judgment = def.isPct && !notApplicable ? judgeRatio(def.key, value, overrides) : null;
  const delta = value != null && compare != null ? value - compare : null;
  const significant = delta != null && Math.abs(delta) >= (def.isPct ? 0.05 : 1);
  const favorable = delta != null ? (def.higherIsBetter ? delta > 0 : delta < 0) : null;
  const tip = def.help + (b ? ` Seuils : sain si ${b.direction === "high" ? "≥" : "≤"} ${b.good} %, critique si ${b.direction === "high" ? "<" : ">"} ${b.warning} % (réglables ci-dessous).` : "");
  const why = notApplicable ? "aucune dépense de logement saisie" : !hasIncome && def.isPct ? "aucun revenu sur la période" : def.key === "savingsRate" || def.key === "avgSavings" ? "soldes de compte manquants" : "non calculable";
  return (
    <div className="py-2.5 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 items-baseline">
      <dt className="text-small text-gray-700 flex items-center gap-1.5 min-w-0">{def.label}<InfoTip text={tip} />
        {judgment && <span className={`ml-1 text-caption px-1.5 py-0.5 rounded ${JUDGMENT_STYLE[judgment].className}`}>{JUDGMENT_STYLE[judgment].label}</span>}
      </dt>
      <dd className="text-right">
        <span className="text-body font-semibold tabular-nums text-ink">
          {notApplicable ? <span className="text-muted font-normal">{msg("budget.taxOpportunities.non_applicable")}</span> : value == null ? <span className="text-muted font-normal">—</span> : def.isPct ? formatPct(value, 1) : <Amount value={value} digits={0} />}
        </span>
        {(value == null || notApplicable) && <span className="block text-caption text-muted">{why}</span>}
        {significant && !notApplicable && (
          <span className={`block text-caption tabular-nums ${favorable ? "text-positive" : "text-negative"}`}>
            <span aria-hidden="true">{delta! > 0 ? "↑" : "↓"} </span>{def.isPct ? formatPt(delta!) : <>{delta! > 0 ? "+" : "−"}<Amount value={Math.abs(delta!)} digits={0} /></>} <span className="text-muted">{compareLabel}</span>
            <span className="sr-only">{favorable ? " (favorable)" : " (défavorable)"}</span>
          </span>
        )}
      </dd>
    </div>
  );
}

export function ThresholdEditor({ prefs, update }: { prefs: Preferences; update: (p: Preferences) => void }) {
  const keys: { key: RatioKey; label: string }[] = [
    { key: "savingsRate", label: msg("budget.analyseParts.taux_d_epargne") }, { key: "investmentRate", label: msg("budget.analyseParts.taux_d_investissement") },
    { key: "fixedToIncome", label: msg("budget.analyseParts.charges_fixes_revenus") }, { key: "variableToIncome", label: msg("budget.analyseParts.charges_variables_revenus") }, { key: "housingRatio", label: msg("budget.analyseParts.ratio_logement") },
  ];
  const cur = prefs.ratioThresholds ?? {};
  const set = (k: string, field: "good" | "warning", v: string) => {
    const b = benchmarkOf(k as RatioKey, cur)!;
    const n = Number(v.replace(",", "."));
    if (!Number.isFinite(n)) return;
    update({ ratioThresholds: { ...cur, [k]: { good: b.good, warning: b.warning, [field]: n } } });
  };
  return (
    <details className="text-small">
      <summary className="cursor-pointer text-muted hover:text-ink">{msg("budget.analyseParts.seuils_des_statuts_sain")}</summary>
      <Note>Repères généraux de finances personnelles, pas un conseil. Pour un ratio où « plus haut est mieux », sain au-dessus du premier seuil et critique sous le second ; l'inverse sinon.</Note>
      <table className="mt-2 text-small">
        <thead><tr className="text-caption text-muted"><th className="text-left font-normal pr-4 py-1">{msg("budget.analyseParts.ratio")}</th><th className="font-normal px-2">{msg("budget.analyseParts.sain")}</th><th className="font-normal px-2">{msg("budget.analyseParts.critique")}</th></tr></thead>
        <tbody>
          {keys.map((k) => { const b = benchmarkOf(k.key, cur)!; return (
            <tr key={k.key}>
              <td className="pr-4 py-1">{k.label} <span className="text-caption text-muted">({b.direction === "high" ? "plus haut = mieux" : "plus bas = mieux"})</span></td>
              <td className="px-2"><label className="sr-only" htmlFor={`g-${k.key}`}>Seuil sain {k.label}</label><input id={`g-${k.key}`} inputMode="decimal" defaultValue={String(b.good)} onBlur={(e) => set(k.key, "good", e.target.value)} className="w-16 text-right border border-gray-300 rounded px-1.5 py-0.5" /> %</td>
              <td className="px-2"><label className="sr-only" htmlFor={`w-${k.key}`}>Seuil critique {k.label}</label><input id={`w-${k.key}`} inputMode="decimal" defaultValue={String(b.warning)} onBlur={(e) => set(k.key, "warning", e.target.value)} className="w-16 text-right border border-gray-300 rounded px-1.5 py-0.5" /> %</td>
            </tr>
          ); })}
        </tbody>
      </table>
    </details>
  );
}
