"use client";
// Récapitulatif du mois (fixe sur grand écran) : état de l'enregistrement, complétude, totaux et contrôle.
import type { SaveStatus } from "@/components/budget/input/useMonthAutosave";
import { Note } from "@/components/help/Help";
import Amount from "@/components/ui/Amount";
import type { Group } from "@/lib/budget/categories";
import { num } from "@/lib/format";
import { msg } from "@/lib/i18n/budget";

function SaveStatusText({ saveStatus, saveError, loadError }: { saveStatus: SaveStatus; saveError: string | null; loadError: string | null }) {
  return (
    <span className="text-sm inline-flex items-center gap-1.5" role="status" aria-live="polite">
      {saveStatus === "saving" && <span className="text-muted">{msg("budget.budgetClient.enregistrement")}</span>}
      {saveStatus === "saved" && <span className="text-positive inline-flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-positive" aria-hidden="true" />{msg("budget.inputClient.enregistre")}</span>}
      {saveStatus === "error" && !loadError && <span className="text-negative">{saveError}</span>}
      {loadError && <span className="text-warning">Lecture en échec : rien n'est enregistré</span>}
    </span>
  );
}

export default function MonthSummary({ saveStatus, saveError, loadError, filled, fillableCount, completion, totals, depensesThisMonth, hasCheck, controlOk, ecart }: {
  saveStatus: SaveStatus; saveError: string | null; loadError: string | null;
  filled: number; fillableCount: number; completion: number; totals: Record<Group, number>; depensesThisMonth: number;
  hasCheck: boolean; controlOk: boolean; ecart: number;
}) {
  return (
    <aside className="lg:sticky lg:top-6 space-y-4" aria-label={msg("budget.inputClient.recapitulatif_du_mois")}>
      <div className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">{msg("budget.inputClient.recapitulatif")}</h2>
          <SaveStatusText saveStatus={saveStatus} saveError={saveError} loadError={loadError} />
        </div>
        <div className="mt-4">
          <div className="flex justify-between text-xs text-muted mb-1.5">
            <span>{msg("budget.inputClient.categories_renseignees")}</span>
            <span className="tabular-nums">{filled}/{fillableCount}</span>
          </div>
          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={fillableCount} aria-valuenow={filled} aria-label={msg("budget.inputClient.categories_renseignees")}>
            <div className="h-full w-full origin-left bg-accent-strong transition-transform" style={{ transform: `scaleX(${completion})` }} />
          </div>
        </div>
        <dl className="mt-5 space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-muted">{msg("budget.taxSheet.revenus")}</dt><dd className="tabular-nums"><Amount value={totals.revenus} /></dd></div>
          <div className="flex justify-between"><dt className="text-muted">{msg("budget.budgetClient.depenses_fixes")}</dt><dd className="tabular-nums"><Amount value={totals.fixes} /></dd></div>
          <div className="flex justify-between"><dt className="text-muted">{msg("budget.budgetClient.depenses_variables")}</dt><dd className="tabular-nums"><Amount value={totals.variables} /></dd></div>
          <div className="flex justify-between border-t border-line pt-2 font-medium"><dt>{msg("budget.inputClient.revenus_depenses")}</dt><dd className="tabular-nums"><Amount value={totals.revenus - depensesThisMonth} /></dd></div>
        </dl>
        <div className="mt-5 pt-4 border-t border-line text-sm">
          {hasCheck ? (
            <p className={controlOk ? "text-positive" : "text-warning"}>
              {controlOk ? "✓ Soldes cohérents" : <>Écart de contrôle : <span className="money tabular-nums">{ecart > 0 ? "+" : ""}{num(ecart, 2)} €</span></>}
            </p>
          ) : (
            <p className="text-small text-muted">{msg("budget.inputClient.renseignez_les_deux_soldes")}</p>
          )}
        </div>
      </div>
      <Note>{msg("budget.inputClient.astuce_entree_passe_au")}</Note>
    </aside>
  );
}
