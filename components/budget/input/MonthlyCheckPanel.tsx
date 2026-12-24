"use client";
// Contrôle mensuel détaillé (registre ligne par ligne) : même équation que l'ajustement (lib/budget/monthInput.ts).
import Amount from "@/components/ui/Amount";
import type { monthCheck } from "@/lib/budget/monthInput";
import { num } from "@/lib/format";
import { msg } from "@/lib/i18n/budget";

export default function MonthlyCheckPanel({ check, hasBalances, investError, controlOk, startBalance, endBalance, prevMonthLabel, prevMonthRevenus, depensesThisMonth, subtotal, expectedEndBalance, ecart, investedDetail }: {
  check: ReturnType<typeof monthCheck>; hasBalances: boolean; investError: string | null; controlOk: boolean;
  startBalance: number | ""; endBalance: number | ""; prevMonthLabel: string; prevMonthRevenus: number; depensesThisMonth: number;
  subtotal: number; expectedEndBalance: number; ecart: number; investedDetail: { label: string; amount: number }[];
}) {
  return (
    <>
      {hasBalances && !check && <p role="status" className="text-small text-warning">{investError ?? "Contrôle du mois : montant investi du mois en cours de lecture."}</p>}
      {check && (
        <section aria-label={msg("budget.inputClient.controle_mensuel")} className={`card p-5 text-sm ${controlOk ? "" : "border-warning-line"}`}>
          <h2 className="font-semibold text-ink mb-3">{msg("budget.inputClient.controle_du_mois")}</h2>
          <dl className="space-y-1.5">
            {[
              { label: msg("budget.inputClient.solde_en_debut_de"), value: Number(startBalance) },
              { label: `+ Revenus de ${prevMonthLabel.toLowerCase()}`, value: prevMonthRevenus },
              { label: msg("budget.inputClient.depenses_du_mois_fixes"), value: -depensesThisMonth },
            ].map((r) => (
              <div key={r.label} className="flex justify-between text-muted"><dt>{r.label}</dt><dd className="tabular-nums"><Amount value={r.value} /></dd></div>
            ))}
            <div className="flex justify-between font-medium text-ink border-t border-line pt-1.5"><dt>{msg("budget.inputClient.solde_de_fin_attendu")}</dt><dd className="tabular-nums"><Amount value={subtotal} /></dd></div>
            {check.expectedEnd !== check.beforeInvest && (
              <div className="flex justify-between text-muted"><dt>{msg("budget.inputClient.investi_ce_mois_ci")}</dt><dd className="tabular-nums"><Amount value={check.expectedEnd - check.beforeInvest} /></dd></div>
            )}
            <div className="flex justify-between font-medium text-ink border-t border-line pt-1.5"><dt>{msg("budget.inputClient.solde_de_fin_attendu_2")}</dt><dd className="tabular-nums"><Amount value={expectedEndBalance} /></dd></div>
            <div className="flex justify-between text-muted"><dt>{msg("budget.inputClient.solde_de_fin_saisi")}</dt><dd className="tabular-nums"><Amount value={Number(endBalance)} /></dd></div>
          </dl>
          {investedDetail.length > 0 && (
            <details className="mt-3">
              <summary className="text-xs text-accent-strong cursor-pointer">Détail des {investedDetail.length} mouvement{investedDetail.length > 1 ? "s" : ""} d'investissement</summary>
              <div className="mt-1 space-y-0.5 pl-2 border-l-2 border-line">
                {investedDetail.map((d, i) => (
                  <div key={i} className="flex justify-between text-xs text-muted"><span>{d.label}</span><span className="tabular-nums"><Amount value={d.amount} /></span></div>
                ))}
              </div>
            </details>
          )}
          <p className={`mt-3 font-medium ${controlOk ? "text-positive" : "text-warning"}`}>
            {controlOk ? "✓ Le solde saisi correspond au solde attendu." : <>Écart de <span className="money tabular-nums">{ecart > 0 ? "+" : ""}{num(ecart, 2)} €</span>{` entre le solde attendu et le solde saisi — vérifiez les soldes, les revenus du mois précédent, les dépenses et les investissements.`}</>}
          </p>
        </section>
      )}
    </>
  );
}
