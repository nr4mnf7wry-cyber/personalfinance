"use client";
// Soldes du compte (début et fin de mois) et montant de la ligne d'ajustement automatique.
import { focusNext, type Category } from "@/components/budget/input/shared";
import Amount from "@/components/ui/Amount";
import { msg } from "@/lib/i18n/budget";

function BalanceInput({ label, value, set, hint }: { label: string; value: number | ""; set: (v: number | "") => void; hint?: string }) {
  return (
    <label className="block">
      <span className="text-xs text-muted">{label}</span>
      <span className="mt-1 flex items-baseline gap-1 border-b border-gray-300 focus-within:border-accent pb-1">
        <input
          type="number" inputMode="decimal" step="0.01" data-amount
          value={value}
          onChange={(e) => set(e.target.value === "" ? "" : Number(e.target.value))}
          onKeyDown={focusNext}
          placeholder="—"
          className="no-spinner text-xl font-semibold w-full bg-transparent border-none p-0 focus:outline-none tabular-nums placeholder:text-gray-400 placeholder:font-normal"
        />
        <span className="text-sm text-muted">€</span>
      </span>
      {hint && <span className="text-xs text-muted mt-1 block">{hint}</span>}
    </label>
  );
}

export default function BalancesSection({ startBalance, setStartBalance, endBalance, setEndBalance, adjustmentCategory, adjustmentAmount, investError, investedThisMonth }: {
  startBalance: number | ""; setStartBalance: (v: number | "") => void; endBalance: number | ""; setEndBalance: (v: number | "") => void;
  adjustmentCategory: Category | null; adjustmentAmount: number | null; investError: string | null; investedThisMonth: number | null;
}) {
  return (
    <section aria-label={msg("budget.inputClient.soldes_du_compte")} className="card p-5 grid grid-cols-2 gap-6">
      <BalanceInput label="Solde en début de mois" value={startBalance} set={setStartBalance} hint="Repris du solde de fin du mois précédent" />
      <BalanceInput label="Solde en fin de mois" value={endBalance} set={setEndBalance} hint="Nécessaire pour calculer l'épargne" />
      {adjustmentCategory && (
        <p className="col-span-2 text-xs text-muted">
          « {adjustmentCategory.name} » est calculé automatiquement : <span className="tabular-nums text-ink">{adjustmentAmount == null ? "—" : <Amount value={adjustmentAmount} />}</span>
          {adjustmentAmount == null && (investError ?? (investedThisMonth === null ? " (montant investi du mois en cours de lecture)" : " (renseignez les deux soldes)"))}
        </p>
      )}
    </section>
  );
}
