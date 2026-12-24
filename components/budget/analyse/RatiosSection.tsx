"use client";
// Ratios et indicateurs de la période, comparaison (année précédente ou moyenne 12 mois) et répartition des revenus.
import type { useRatioData } from "@/components/budget/analyse/useRatioData";
import { RatioRow, ThresholdEditor } from "@/components/budget/AnalyseParts";
import { RATIO_GROUPS } from "@/components/budget/RatioDefs";
import { Note } from "@/components/help/Help";
import { fieldBase } from "@/components/ui/Field";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/budget/categories";
import { formatPct } from "@/lib/format";
import type { usePreferences } from "@/lib/hooks/usePreferences";
import { msg } from "@/lib/i18n/budget";

type RatioData = ReturnType<typeof useRatioData>;
type Prefs = ReturnType<typeof usePreferences>;

export default function RatiosSection({ isWholeYear, selYear, selMonth, compareMode, setCompareMode, ratios, compareRatios, incomeAllocation, allocationParts, prefs, updatePrefs }: {
  isWholeYear: boolean; selYear: number; selMonth: number | "all"; compareMode: "lastYear" | "avg12"; setCompareMode: (m: "lastYear" | "avg12") => void;
  ratios: RatioData["ratios"]; compareRatios: RatioData["compareRatios"]; incomeAllocation: RatioData["incomeAllocation"]; allocationParts: RatioData["allocationParts"];
  prefs: Prefs["prefs"]; updatePrefs: Prefs["update"];
}) {
  return (
    <section className="space-y-5" aria-labelledby="h-ratios">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="h-ratios" className="text-h2 text-ink">Ratios — {isWholeYear ? selYear : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`}</h2>
          <Note>{msg("budget.dashboardAnalyse.une_variation_est_verte")}</Note>
        </div>
        <label className="text-small text-muted flex flex-wrap items-center gap-2">{msg("budget.dashboardAnalyse.comparer_avec")}
          <select className={`${fieldBase} max-w-full px-2.5 py-1.5`} value={compareMode} onChange={(e) => setCompareMode(e.target.value as any)}>
            <option value="lastYear">{isWholeYear ? `l'année ${selYear - 1}` : `${MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} ${selYear - 1}`}</option>
            <option value="avg12">{msg("budget.dashboardAnalyse.la_moyenne_des_12")}</option>
          </select>
        </label>
      </div>

      {incomeAllocation.totalRevenus > 0 && (
        <div>
          <p className="text-small text-muted mb-1.5">{msg("budget.dashboardAnalyse.ou_va_chaque_euro")}</p>
          <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-gray-100" aria-hidden="true">
            {allocationParts.filter((x) => x.pct > 0.3).map((x) => <div key={x.label} style={{ width: `${Math.min(x.pct, 100)}%`, backgroundColor: x.color }} />)}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-caption text-gray-600">
            {allocationParts.filter((x) => Math.abs(x.pct) > 0.3 || x.label !== "Écart non expliqué").map((x) => (
              <li key={x.label} className="flex items-center gap-1.5"><span aria-hidden="true" className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: x.color }} />{x.label} {formatPct(x.pct, 1)}</li>
            ))}
          </ul>
        </div>
      )}
      {incomeAllocation.totalRevenus <= 0 && <p className="text-small text-muted">{msg("budget.dashboardAnalyse.aucun_revenu_saisi_sur")}</p>}

      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        {RATIO_GROUPS.map((g) => (
          <div key={g.title}>
            <h3 className="text-h3 text-ink border-b border-line pb-2">{g.title}</h3>
            <dl className="divide-y divide-line">
              {g.items.map((r) => <RatioRow key={r.key} def={r} value={ratios[r.key] as number | null} compare={compareRatios ? (compareRatios[r.key] as number | null) : null}
                compareLabel={compareMode === "avg12" ? "vs moyenne 12 mois" : `vs ${isWholeYear ? selYear - 1 : `${MONTH_SHORT[(selMonth as number) - 1]} ${selYear - 1}`}`}
                housingApplicable={ratios.housingApplicable} hasIncome={incomeAllocation.totalRevenus > 0} overrides={prefs.ratioThresholds} />)}
            </dl>
          </div>
        ))}
      </div>
      <ThresholdEditor prefs={prefs} update={updatePrefs} />
    </section>
  );
}
