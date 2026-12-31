"use client";
// Groupe de catégories (revenus, fixes, variables) en mode détaillé, avec l'ajout d'une ligne ;
// totaux par groupe en mode condensé.
import { useState } from "react";
import CategoryRow, { type RowContext } from "@/components/budget/input/CategoryRow";
import { DETAILED_GROUPS, type Category } from "@/components/budget/input/shared";
import StarterChips from "@/components/budget/StarterChips";
import { RevenueHead, type RevenueOwners } from "@/components/couple/revenue";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { fieldBase } from "@/components/ui/Field";
import { GROUP_LABELS, type Group } from "@/lib/budget/categories";
import { msg } from "@/lib/i18n/budget";

export function CondensedTotals({ totals }: { totals: Record<Group, number | null> }) {
  return (
    <section className="card divide-y divide-line" aria-label={msg("budget.inputClient.totaux_du_mois")}>
      {DETAILED_GROUPS.map((g) => (
        <div key={g} className="flex justify-between px-5 py-3 text-sm">
          <span className="text-muted">{GROUP_LABELS[g]}</span>
          <span className="tabular-nums font-medium">{totals[g] == null ? "—" : <Amount value={totals[g]!} />}</span>
        </div>
      ))}
    </section>
  );
}

/** Compte à deux : les revenus sous chaque prénom, chacun avec son total et sa propre ligne d'ajout. */
export function RevenueSections({ cats, owners, total, row, onAdd }: { cats: Category[]; owners: RevenueOwners; total: number | null; row: RowContext; onAdd: (group: Group, revenue: { name: string; ownerId: string | null }) => void }) {
  return (
    <section aria-labelledby="grp-revenus" className="space-y-4">
      <div className="flex items-baseline justify-between px-1">
        <h2 id="grp-revenus" className="text-sm font-semibold text-ink">{GROUP_LABELS.revenus}</h2>
        <span className="text-sm text-muted tabular-nums">{total == null ? "—" : <Amount value={total} />}</span>
      </div>
      {owners.group(cats, (c) => c.name).map((g) => (
        <section key={g.owner ?? "both"} aria-label={`Revenus, ${g.name}`}>
          <div className="px-1 pb-2"><RevenueHead owner={g.owner} name={g.name} total={g.items.some((c) => row.amounts[c.id] !== undefined) ? g.items.reduce((a, c) => a + (row.amounts[c.id] ?? 0), 0) : undefined} /></div>
          <div className="card divide-y divide-line">
            {g.items.map((c) => <CategoryRow key={c.id} c={c} g="revenus" ctx={row} />)}
            <AddRevenue name={g.name} onAdd={(name) => onAdd("revenus", { name, ownerId: g.owner })} />
          </div>
          {g.owner && <StarterChips group="revenus" who={g.name} existing={g.items.map((c) => owners.short(c.name))} onPick={(name) => onAdd("revenus", { name, ownerId: g.owner })} className="mt-2" />}
        </section>
      ))}
    </section>
  );
}
function AddRevenue({ name, onAdd }: { name: string; onAdd: (v: string) => void }) {
  const [v, setV] = useState(""); const add = () => { if (v.trim()) { onAdd(v); setV(""); } };
  return (
    <div className="px-4 py-2.5 flex flex-wrap items-center gap-2">
      <span className="text-muted" aria-hidden="true">+</span>
      <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="Ajouter un revenu…" aria-label={`Ajouter un revenu, ${name}`}
        className="flex-1 min-w-[160px] text-sm bg-transparent border-none focus:outline-none placeholder:text-gray-400" />
      {v && <Button variant="secondary" onClick={add}>{msg("budget.privateInvestments.ajouter")}</Button>}
    </div>
  );
}

export default function GroupSection({ g, cats, total, row, newCatName, setNewCatName, newCatExpiry, setNewCatExpiry, handleAddCategory }: {
  g: Group; cats: Category[]; total: number | null; row: RowContext;
  newCatName: Record<Group, string>; setNewCatName: (f: (x: Record<Group, string>) => Record<Group, string>) => void;
  newCatExpiry: Record<Group, string>; setNewCatExpiry: (f: (x: Record<Group, string>) => Record<Group, string>) => void;
  handleAddCategory: (group: Group, picked?: { name: string }) => void;
}) {
  return (
    <section aria-labelledby={`grp-${g}`}>
      <div className="flex items-baseline justify-between mb-2 px-1">
        <h2 id={`grp-${g}`} className="text-sm font-semibold text-ink">{GROUP_LABELS[g]}</h2>
        <span className="text-sm text-muted tabular-nums">{total == null ? "—" : <Amount value={total} />}</span>
      </div>
      <div className="card divide-y divide-line">
        {cats.map((c) => <CategoryRow key={c.id} c={c} g={g} ctx={row} />)}

        {/* Ajout d'une catégorie */}
        <div className="px-4 py-2.5 flex flex-wrap items-center gap-2">
          <span className="text-muted" aria-hidden="true">+</span>
          <input
            placeholder={`Ajouter une ligne aux ${GROUP_LABELS[g].toLowerCase()}…`}
            aria-label={`Ajouter une catégorie aux ${GROUP_LABELS[g].toLowerCase()}`}
            value={newCatName[g]}
            onChange={(e) => setNewCatName((x) => ({ ...x, [g]: e.target.value }))}
            onKeyDown={(e) => e.key === "Enter" && handleAddCategory(g)}
            className="flex-1 min-w-[160px] text-sm bg-transparent border-none focus:outline-none placeholder:text-gray-400"
          />
          {g === "fixes" && newCatName[g] && (
            <label className="text-xs text-muted flex items-center gap-1.5">
              {msg("budget.inputClient.jusqu_au")}
              <input type="date" value={newCatExpiry[g]} onChange={(e) => setNewCatExpiry((x) => ({ ...x, [g]: e.target.value }))}
                className={`${fieldBase} px-2 py-1 text-xs`} />
            </label>
          )}
          {newCatName[g] && <Button variant="secondary" onClick={() => handleAddCategory(g)}>{msg("budget.privateInvestments.ajouter")}</Button>}
        </div>
      </div>
      <StarterChips group={g} existing={cats.map((c) => c.name)} onPick={(name) => handleAddCategory(g, { name })} className="mt-2" />
    </section>
  );
}
