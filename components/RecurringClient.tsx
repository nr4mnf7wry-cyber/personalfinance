"use client";

import { num } from "@/lib/format";
import { useMemo } from "react";
import { Money } from "@/components/BlurToggle";
import MonthYearPicker from "@/components/MonthYearPicker";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import DataTable from "@/components/ui/DataTable";
import { detectRecurring } from "@/lib/budget";
import { MONTH_LABELS } from "@/lib/categories";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePeriod } from "@/lib/usePeriod";
import StatTile from "@/components/StatTile";
import PageHeader from "@/components/ui/PageHeader";

export default function RecurringClient() {
  const { year, month, setPeriod } = usePeriod();
  const snap = useWealthSnapshot();
  const recurring = useMemo(() => detectRecurring(snap.entries, year, month), [snap.entries, year, month]);
  const recurringAnnual = recurring.reduce((s, r) => s + r.annual, 0);

  if (snap.loading) return <PageSkeleton />;
  if (snap.error) return <ErrorState message={snap.error} onRetry={snap.refresh} />;

  return (
    <div className="space-y-6">
      <PageHeader title="Charges récurrentes" subtitle={`Sur les 12 mois jusqu'à ${MONTH_LABELS[month - 1].toLowerCase()} ${year}`}>
        <MonthYearPicker year={year} month={month} onChange={setPeriod} />
      </PageHeader>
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
              <DataTable
                caption="Charges récurrentes détectées"
                rows={recurring}
                rowKey={(r) => r.group + r.name}
                defaultSort={{ key: "annual", dir: "desc" }}
                columns={[
                  { key: "name", header: "Catégorie", primary: true, sortValue: (r) => r.name, render: (r) => r.name },
                  { key: "typical", header: "Montant type", numeric: true, sortValue: (r) => r.typical, render: (r) => <Money value={r.typical} /> },
                  { key: "last", header: "Dernier mois", numeric: true, sortValue: (r) => r.lastAmount, render: (r) => (
                    <>
                      <Money value={r.lastAmount} />
                      {Math.abs(r.changePct) >= 5 && (
                        <span className={`ml-2 text-caption ${r.changePct > 0 ? "text-negative" : "text-positive"}`}>
                          <span aria-hidden="true">{r.changePct > 0 ? "▲" : "▼"}</span>
                          <span className="sr-only">{r.changePct > 0 ? "hausse de" : "baisse de"}</span> {num(Math.abs(r.changePct), 0)} %
                        </span>
                      )}
                    </>
                  ) },
                  { key: "annual", header: "Par an", numeric: true, sortValue: (r) => r.annual, render: (r) => <Money value={r.annual} /> },
                  { key: "seen", header: "Présence", numeric: true, hideOnMobile: true, sortValue: (r) => r.monthsSeen / r.span, render: (r) => <span className="text-muted">{r.monthsSeen}/{r.span} mois</span> },
                ]}
                total={{ label: "Total", cells: { typical: <Money value={recurring.reduce((x, r) => x + r.typical, 0)} />, annual: <Money value={recurringAnnual} /> } }}
              />
            )}
          </section>
    </div>
  );
}
