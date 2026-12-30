"use client";
// Ligne d'une catégorie dans la saisie du mois : nom, tags, montant, menu d'actions et arrêt à partir d'un mois.
import { focusNext, type Category, type GoalOption, type ProjectLink } from "@/components/budget/input/shared";
import type { RevenueOwners } from "@/components/couple/revenue";
import SalaryInline from "@/components/tax/SalaryInline";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { fieldBase } from "@/components/ui/Field";
import type { Group } from "@/lib/budget/categories";
import type { useSalaryLedger } from "@/lib/hooks/useSalaryLedger";
import { msg } from "@/lib/i18n/budget";
import type { TaxParam } from "@/lib/tax/params";
import { salaryPersonOf } from "@/lib/tax/salary";
import type { Dispatch, SetStateAction } from "react";

/** État et actions de la saisie partagés par toutes les lignes (l'état reste dans InputClient). */
export type RowContext = {
  year: number; month: number;
  amounts: Record<string, number | undefined>; setAmounts: Dispatch<SetStateAction<Record<string, number | undefined>>>;
  tags: Record<string, string[]>; setTags: Dispatch<SetStateAction<Record<string, string[]>>>;
  projects: Record<string, ProjectLink | null>; setProjects: Dispatch<SetStateAction<Record<string, ProjectLink | null>>>;
  goalList: GoalOption[]; adjustmentAmount: number | null;
  menuOpenId: string | null; setMenuOpenId: (id: string | null) => void;
  stoppingCategoryId: string | null; setStoppingCategoryId: (id: string | null) => void;
  stopMonthValue: string; setStopMonthValue: (v: string) => void;
  /** compte à deux : revenus par personne, et membre connecté (ses fiches de paie seulement) */ owners: RevenueOwners | null; me: string | null;
  salary: ReturnType<typeof useSalaryLedger>; taxParams: TaxParam[]; taxParamsError: string | null;
  handleRenameCategory: (cat: Category, newName: string) => void;
  handleSwitchFixedVariable: (cat: Category) => void;
  handleToggleFlag: (cat: Category, flag: "isInvestment" | "isAdjustment") => void;
  handleSetParentGroup: (cat: Category, value: string) => void;
  handleStopCategory: (cat: Category, stopYear: number, stopMonth: number) => void;
  handleDeleteCategory: (cat: Category) => void;
};

export default function CategoryRow({ c, g, ctx }: { c: Category; g: Group; ctx: RowContext }) {
  const {
    year, month, amounts, setAmounts, tags, setTags, projects, setProjects, goalList, adjustmentAmount,
    menuOpenId, setMenuOpenId, stoppingCategoryId, setStoppingCategoryId, stopMonthValue, setStopMonthValue,
    owners, me, salary, taxParams, taxParamsError,
    handleRenameCategory, handleSwitchFixedVariable, handleToggleFlag, handleSetParentGroup, handleStopCategory, handleDeleteCategory,
  } = ctx;
  const shown = owners && g === "revenus" ? owners.short(c.name) : c.name;
  const person = g === "revenus" && salary.ledger && (!owners || c.ownerId === me) ? salaryPersonOf(salary.ledger, shown) : null;
  const empty = !c.isAdjustment && amounts[c.id] === undefined;
  return (
    <><div className="relative px-4 py-2 flex items-center gap-3 hover:bg-gray-50/60">
      <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${empty ? "bg-gray-300" : "bg-accent-strong"}`} />
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <input
          defaultValue={shown}
          onBlur={(e) => { if (e.target.value.trim() !== shown) handleRenameCategory(c, e.target.value); }}
          aria-label={`Nom de la catégorie ${c.name}`}
          className="min-w-0 flex-1 text-sm text-ink bg-transparent border border-transparent hover:border-gray-200 rounded px-1 py-0.5 focus:border-gray-300 focus:outline-none truncate"
        />
        {c.isAdjustment && <span className="text-xs bg-cream text-accent-strong rounded px-1.5 py-0.5 shrink-0">{msg("budget.inputClient.auto")}</span>}
        {projects[c.id] && <span className="text-xs bg-cream text-accent-strong rounded px-1.5 py-0.5 shrink-0 truncate max-w-[9rem]" title="Dépense liée à un projet">{goalList.find((x) => x.id === projects[c.id]!.projectId)?.name ?? "Projet"}</span>}
      </div>

      {(g === "fixes" || g === "variables") && (
        <input
          placeholder={msg("budget.inputClient.tags_2")}
          aria-label={`Tags pour ${c.name}`}
          value={(tags[c.id] ?? []).join(", ")}
          onChange={(e) => setTags((t) => ({ ...t, [c.id]: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) }))}
          title={msg("budget.inputClient.tags_libres_separes_par")}
          className="hidden sm:block text-xs text-muted bg-transparent border border-transparent hover:border-gray-200 rounded px-1.5 py-1 w-24 shrink-0 focus:border-gray-300 focus:outline-none placeholder:text-gray-400"
        />
      )}

      {c.isAdjustment ? (
        <span className="w-28 text-right text-sm text-muted italic tabular-nums shrink-0">{adjustmentAmount == null ? "—" : <Amount value={adjustmentAmount} />}</span>
      ) : (
        <div className="relative shrink-0">
          <input
            type="number" inputMode="decimal" step="0.01" data-amount
            aria-label={`Montant pour ${c.name}`}
            value={amounts[c.id] ?? ""}
            placeholder="—"
            onChange={(e) => setAmounts((a) => ({ ...a, [c.id]: e.target.value === "" ? undefined : Number(e.target.value) }))}
            onKeyDown={focusNext}
            className={`${fieldBase} no-spinner pl-3 pr-6 py-2 w-28 text-right tabular-nums focus:border-accent focus:outline-none placeholder:text-gray-400`}
          />
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted pointer-events-none">€</span>
        </div>
      )}

      <button
        onClick={() => setMenuOpenId(menuOpenId === c.id ? null : c.id)}
        aria-label={`Actions pour ${c.name}`} aria-expanded={menuOpenId === c.id}
        className="text-muted hover:text-ink hover:bg-gray-100 rounded w-8 h-8 shrink-0"
      >
        ⋯
      </button>

      {menuOpenId === c.id && (
        <div className="absolute right-2 top-11 z-10 card bg-surface shadow-elev-2 py-1 w-72 text-sm">
          {(g === "fixes" || g === "variables") && (
            <>
              <button onClick={() => handleSwitchFixedVariable(c)} className="w-full text-left px-4 py-2 hover:bg-gray-50">
                Passer en dépense {g === "fixes" ? "variable" : "fixe"}
              </button>
              <button onClick={() => { handleToggleFlag(c, "isAdjustment"); setMenuOpenId(null); }} className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center justify-between">
                Ajustement automatique {c.isAdjustment && <span className="text-accent-strong">✓</span>}
              </button>
              <div className="px-4 py-2 border-t border-line">
                <label className="text-xs text-muted block mb-1" htmlFor={`proj-${c.id}`}>Projet</label>
                <select id={`proj-${c.id}`} value={projects[c.id] ? `${projects[c.id]!.projectId}|${projects[c.id]!.lineId ?? ""}` : ""}
                  onChange={(e) => { const [pid, lid] = e.target.value.split("|"); setProjects((p) => ({ ...p, [c.id]: pid ? { projectId: pid, lineId: lid || null } : null })); }}
                  className="w-full text-sm border border-gray-300 rounded px-2 py-1.5">
                  <option value="">Aucun</option>
                  {goalList.filter((x) => x.type === "project" && !x.archived && x.status !== "closed").map((x) => [
                    <option key={x.id} value={`${x.id}|`}>{x.name}</option>,
                    ...x.lines.map((l) => <option key={l.id} value={`${x.id}|${l.id}`}>{x.name} › {l.name}</option>),
                  ])}
                </select>
              </div>
              <div className="px-4 py-2 border-t border-line sm:hidden">
                <label className="text-xs text-muted block mb-1">{msg("budget.inputClient.tags")}</label>
                <input value={(tags[c.id] ?? []).join(", ")}
                  onChange={(e) => setTags((t) => ({ ...t, [c.id]: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) }))}
                  className="w-full text-sm border border-gray-300 rounded px-2 py-1.5" placeholder={msg("budget.inputClient.vacances_cadeaux")} />
              </div>
            </>
          )}
          <div className="px-4 py-2 border-t border-line">
            <label className="text-xs text-muted block mb-1">{msg("budget.inputClient.regroupement_ex_voiture_pour")}</label>
            <input defaultValue={c.parentGroup ?? ""} onBlur={(e) => handleSetParentGroup(c, e.target.value)} placeholder={msg("budget.inputClient.aucun")}
              className="w-full text-sm border border-gray-300 rounded px-2 py-1.5 focus:border-accent focus:outline-none" />
          </div>
          <button onClick={() => { setStoppingCategoryId(c.id); setStopMonthValue(`${year}-${String(month).padStart(2, "0")}`); setMenuOpenId(null); }}
            className="w-full text-left px-4 py-2 hover:bg-gray-50 border-t border-line">
            {msg("budget.inputClient.arreter_a_partir_d")}
          </button>
          <button onClick={() => { handleDeleteCategory(c); setMenuOpenId(null); }} className="w-full text-left px-4 py-2 hover:bg-negative-soft text-negative">
            {msg("budget.inputClient.supprimer_la_categorie")}
          </button>
        </div>
      )}

      {stoppingCategoryId === c.id && (
        <div className="absolute left-2 right-2 top-11 z-10 card bg-surface shadow-elev-2 p-3 flex flex-wrap items-center gap-3 text-sm">
          <label htmlFor={`stop-${c.id}`} className="text-ink">{msg("budget.inputClient.ne_plus_afficher_a")}</label>
          <input id={`stop-${c.id}`} type="month" value={stopMonthValue} onChange={(e) => setStopMonthValue(e.target.value)} className={`${fieldBase} px-2 py-1`} />
          <Button variant="primary" onClick={() => { const [y, m] = stopMonthValue.split("-").map(Number); if (y && m) handleStopCategory(c, y, m); }}>{msg("budget.inputClient.confirmer")}</Button>
          <Button variant="ghost" onClick={() => setStoppingCategoryId(null)}>{msg("budget.debtsClient.annuler")}</Button>
        </div>
      )}
    </div>
    {taxParamsError && person != null && <p role="alert" className="px-4 pb-2 -mt-1 text-xs text-warning">{taxParamsError}</p>}
    {salary.ledger && person != null && (
      <div className="px-4 pb-2 -mt-1"><SalaryInline ledger={salary.ledger} update={salary.update} encryption={salary.encryption} year={year} month={month}
        person={person} net={amounts[c.id] ?? null} params={taxParams} label={c.name} /></div>
    )}
    </>
  );
}
