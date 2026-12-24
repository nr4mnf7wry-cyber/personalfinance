"use client";
// En-tête de la saisie du mois : période, mode d'affichage et import Excel.
import ExcelImport from "@/components/budget/ExcelImport";
import { Note } from "@/components/help/Help";
import { buttonClass } from "@/components/ui/Button";
import MonthYearPicker from "@/components/ui/MonthYearPicker";
import PageHeader from "@/components/ui/PageHeader";
import { MONTH_LABELS } from "@/lib/budget/categories";
import { msg } from "@/lib/i18n/budget";

export default function MonthHeader({ year, month, setPeriod, detailed, setDetailed, refetchCategories }: {
  year: number; month: number; setPeriod: (year: number, month: number) => void;
  detailed: boolean; setDetailed: (d: boolean) => void; refetchCategories: () => void;
}) {
  return (
    <PageHeader title={msg("budget.nav.saisie_du_mois")} subtitle={`${MONTH_LABELS[month - 1]} ${year}`}>
      <MonthYearPicker year={year} month={month} onChange={setPeriod} />
      <div role="radiogroup" aria-label={msg("budget.inputClient.mode_d_affichage")} className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-surface text-sm">
        {[false, true].map((d) => (
          <button key={String(d)} role="radio" aria-checked={detailed === d} onClick={() => setDetailed(d)}
            className={`px-3 py-1.5 rounded-md ${detailed === d ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}>
            {d ? "Détaillé" : "Condensé"}
          </button>
        ))}
      </div>
      <details className="relative">
        <summary className={buttonClass("ghost", "sm", "list-none cursor-pointer")} aria-label={msg("budget.pageHeader.autres_actions")}>⋯</summary>
        <div className="absolute right-0 mt-1 z-20 card bg-surface shadow-elev-2 p-2 w-64">
          <ExcelImport onImported={() => refetchCategories()} />
          <Note>{msg("budget.inputClient.cree_les_categories_et")}</Note>
        </div>
      </details>
    </PageHeader>
  );
}
