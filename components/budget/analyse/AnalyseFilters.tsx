"use client";
// Filtres de l'analyse : année, mois (ou toute l'année), catégorie, tag et regroupement.
import { ALL_MONTHS, CURRENT_MONTH, CURRENT_YEAR, type SelMonth } from "@/components/budget/analyse/shared";
import { fieldBase } from "@/components/ui/Field";
import { displayCategory } from "@/lib/budget/categoryNames";
import { msg } from "@/lib/i18n/budget";

export default function AnalyseFilters({ years, selYear, setSelYear, selMonth, setSelMonth, monthOptions, selCategory, setSelCategory, categoryOptions, selTag, setSelTag, tagOptions, selParentGroup, setSelParentGroup, parentGroupOptions }: {
  years: number[]; selYear: number; setSelYear: (y: number) => void; selMonth: SelMonth; setSelMonth: (m: SelMonth) => void; monthOptions: string[];
  selCategory: string; setSelCategory: (c: string) => void; categoryOptions: string[];
  selTag: string; setSelTag: (t: string) => void; tagOptions: string[];
  selParentGroup: string; setSelParentGroup: (p: string) => void; parentGroupOptions: string[];
}) {
  return (
    <div className="flex flex-wrap gap-3 items-center card p-4">
      <span className="text-sm text-gray-400">Filtrer :</span>
      <select aria-label={msg("budget.dashboardAnalyse.annee")} value={selYear} onChange={(e) => setSelYear(Number(e.target.value))} className={`${fieldBase} px-3 py-2`}>
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
      <select aria-label={msg("budget.patrimoineEnsemble.mois")} value={selMonth} onChange={(e) => setSelMonth(e.target.value === ALL_MONTHS ? ALL_MONTHS : Number(e.target.value))} className={`${fieldBase} px-3 py-2`}>
        <option value={ALL_MONTHS}>{msg("budget.dashboardAnalyse.toute_l_annee")}</option>
        {monthOptions.map((m, i) => <option key={m} value={i + 1}>{m}{selYear === CURRENT_YEAR && i + 1 === CURRENT_MONTH ? " (en cours)" : ""}</option>)}
      </select>
      <select aria-label={msg("budget.budgetClient.categorie")} value={selCategory} onChange={(e) => setSelCategory(e.target.value)} className={`${fieldBase} px-3 py-2`}>
        <option value="all">{msg("budget.dashboardAnalyse.toutes_categories")}</option>
        {categoryOptions.map((c) => <option key={c} value={c}>{displayCategory(c)}</option>)}
      </select>
      {tagOptions.length > 0 && (
        <select aria-label={msg("budget.dashboardAnalyse.tag")} value={selTag} onChange={(e) => setSelTag(e.target.value)} className={`${fieldBase} px-3 py-2`}>
          <option value="all">{msg("budget.dashboardAnalyse.tous_les_tags")}</option>
          {tagOptions.map((t) => <option key={t} value={t}>#{t}</option>)}
        </select>
      )}
      {parentGroupOptions.length > 0 && (
        <select aria-label={msg("budget.categoriesManager.regroupement")} value={selParentGroup} onChange={(e) => setSelParentGroup(e.target.value)} className={`${fieldBase} px-3 py-2`}>
          <option value="all">{msg("budget.dashboardAnalyse.tous_les_regroupements")}</option>
          {parentGroupOptions.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      )}
    </div>
  );
}
