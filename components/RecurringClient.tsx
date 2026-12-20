"use client";

import { useMemo } from "react";
import { Money } from "@/components/BlurToggle";
import MonthYearPicker from "@/components/MonthYearPicker";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { POSITIVE, NEGATIVE } from "@/lib/theme";
import { detectRecurring } from "@/lib/budget";
import { MONTH_LABELS } from "@/lib/categories";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePeriod } from "@/lib/usePeriod";
import StatTile from "@/components/StatTile";

export default function RecurringClient() {
  const { year, month, setPeriod } = usePeriod();
  const snap = useWealthSnapshot();
  const recurring = useMemo(() => detectRecurring(snap.entries, year, month), [snap.entries, year, month]);
  const recurringAnnual = recurring.reduce((s, r) => s + r.annual, 0);

  if (snap.loading) return <PageSkeleton />;
  if (snap.error) return <ErrorState message={snap.error} onRetry={snap.refresh} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Charges récurrentes</h1>
          <p className="text-sm text-gray-500">Sur les 12 mois jusqu'à {MONTH_LABELS[month - 1]} {year}</p>
        </div>
        <MonthYearPicker year={year} month={month} onChange={setPeriod} />
      </div>
      {recurring.length > 0 && (
        <div className="grid grid-cols-2 gap-4 max-w-xl">
          <StatTile label="Par mois" value={recurringAnnual / 12} />
          <StatTile label="Par an" value={recurringAnnual} />
        </div>
      )}
      <section className="card p-5" aria-label="Charges récurrentes détectées">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
              <h2 className="text-sm font-medium">Charges récurrentes détectées</h2>
              {recurring.length > 0 && <p className="text-sm text-gray-500">Coût annuel estimé : <Money value={recurringAnnual} /></p>}
            </div>
            <p className="text-xs text-gray-500 mb-4">
              Dépenses présentes presque tous les mois sur les 12 derniers mois, à montant stable (fixes : écart ≤ 15 % ; variables : ≥ 6 mois et écart ≤ 8 %). Détection basée sur vos saisies mensuelles.
            </p>
            {recurring.length === 0 ? (
              <p className="text-sm text-gray-500">Pas encore assez d'historique pour détecter des charges récurrentes (3 mois minimum).</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-gray-500">
                    <tr>
                      <th className="text-left font-normal py-2">Catégorie</th>
                      <th className="text-right font-normal py-2">Montant type</th>
                      <th className="text-right font-normal py-2">Dernier mois</th>
                      <th className="text-right font-normal py-2">Par an</th>
                      <th className="text-right font-normal py-2 hidden sm:table-cell">Présence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recurring.map((r) => (
                      <tr key={r.group + r.name} className="border-t border-[var(--border)]">
                        <td className="py-2">{r.name}</td>
                        <td className="py-2 text-right"><Money value={r.typical} /></td>
                        <td className="py-2 text-right">
                          <Money value={r.lastAmount} />
                          {Math.abs(r.changePct) >= 5 && (
                            <span className="ml-2 text-xs" style={{ color: r.changePct > 0 ? NEGATIVE : POSITIVE }}>
                              {r.changePct > 0 ? "▲" : "▼"} {Math.abs(r.changePct).toFixed(0)} %
                            </span>
                          )}
                        </td>
                        <td className="py-2 text-right"><Money value={r.annual} /></td>
                        <td className="py-2 text-right text-gray-500 hidden sm:table-cell">{r.monthsSeen}/{r.span} mois</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
    </div>
  );
}
