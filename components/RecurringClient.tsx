"use client";

import { useMemo, useState } from "react";
import { Money } from "@/components/BlurToggle";
import MonthYearPicker from "@/components/MonthYearPicker";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import DataTable from "@/components/ui/DataTable";
import PageHeader from "@/components/ui/PageHeader";
import InfoTip from "@/components/ui/InfoTip";
import RowMenu from "@/components/ui/RowMenu";
import { PrimaryKpi } from "@/components/ui/Kpi";
import { useToast } from "@/components/ui/Toast";
import { detectRecurring, type RecurringItem } from "@/lib/budget";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/categories";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePeriod } from "@/lib/usePeriod";
import { usePreferences } from "@/lib/usePreferences";
import { displayCategory } from "@/lib/categoryNames";
import { formatPctSmart } from "@/lib/format";

const METHOD = "Dépenses présentes presque tous les mois sur les 12 derniers mois, à montant stable (charges fixes : 3 mois au moins et écart ≤ 15 % ; charges variables : 6 mois au moins et écart ≤ 8 %). Détection automatique à partir de vos saisies mensuelles. Les échéances sont mensuelles : la prochaine est le mois qui suit la dernière saisie.";

// Présence sur 12 mois : un point par mois (plein = montant saisi). Le texte reste lisible par les lecteurs d'écran.
function Presence({ r, end }: { r: RecurringItem; end: { year: number; month: number } }) {
  const seen = r.presence.filter(Boolean).length;
  return (
    <span className="inline-flex items-center gap-[3px]" title={`${seen}/${r.presence.length} mois`}>
      {r.presence.map((p, k) => {
        const d = new Date(end.year, end.month - r.presence.length + k, 1);
        return <span key={k} aria-hidden="true" title={`${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`} className={`w-1.5 h-1.5 rounded-full ${p ? "bg-ink" : "bg-gray-200"}`} />;
      })}
      <span className="sr-only">{seen} mois sur {r.presence.length}</span>
    </span>
  );
}

export default function RecurringClient() {
  const { year, month, setPeriod } = usePeriod();
  const snap = useWealthSnapshot();
  const { prefs, update } = usePreferences();
  const toast = useToast();
  const [showHidden, setShowHidden] = useState(false);
  const detected = useMemo(() => detectRecurring(snap.entries, year, month), [snap.entries, year, month]);
  const hiddenKeys = new Set(prefs.nonRecurring ?? []);
  const keyOf = (r: RecurringItem) => `${r.group}::${r.name}`;
  const recurring = detected.filter((r) => !hiddenKeys.has(keyOf(r)));
  const hidden = detected.filter((r) => hiddenKeys.has(keyOf(r)));
  const recurringAnnual = recurring.reduce((s, r) => s + r.annual, 0);

  const setHidden = (r: RecurringItem, hide: boolean) => {
    const next = hide ? [...(prefs.nonRecurring ?? []), keyOf(r)] : (prefs.nonRecurring ?? []).filter((k) => k !== keyOf(r));
    update({ nonRecurring: Array.from(new Set(next)) });
    toast(hide ? `« ${displayCategory(r.name)} » n'est plus comptée comme récurrente.` : `« ${displayCategory(r.name)} » est de nouveau comptée.`);
  };

  if (snap.loading) return <PageSkeleton />;
  if (snap.error) return <ErrorState message={snap.error} onRetry={snap.refresh} />;

  const monthLabel = (x: { year: number; month: number }) => `${MONTH_SHORT[x.month - 1]} ${x.year}`;

  return (
    <div className="space-y-8">
      <PageHeader title="Charges récurrentes" subtitle={`Sur les 12 mois jusqu'à ${MONTH_LABELS[month - 1].toLowerCase()} ${year}`}>
        <MonthYearPicker year={year} month={month} onChange={setPeriod} />
      </PageHeader>

      {recurring.length > 0 && (
        <PrimaryKpi label="Charges récurrentes par mois" value={recurringAnnual / 12}
          note={<>soit <Money value={recurringAnnual} digits={0} /> par an · {recurring.length} charge{recurring.length > 1 ? "s" : ""}</>} />
      )}

      <section aria-labelledby="h-rec">
        <h2 id="h-rec" className="text-h2 text-ink flex items-center gap-1">Charges détectées<InfoTip text={METHOD} /></h2>
        {recurring.length === 0 ? (
          <p className="text-small text-muted mt-2">Pas encore assez d'historique pour détecter des charges récurrentes (3 mois minimum).</p>
        ) : (
          <div className="mt-3">
            <DataTable
              caption="Charges récurrentes détectées"
              rows={recurring}
              rowKey={keyOf}
              defaultSort={{ key: "annual", dir: "desc" }}
              columns={[
                { key: "name", header: "Catégorie", primary: true, sortValue: (r) => displayCategory(r.name), render: (r) => displayCategory(r.name) },
                { key: "typical", header: "Montant habituel", numeric: true, sortValue: (r) => r.typical, render: (r) => <Money value={r.typical} /> },
                { key: "last", header: "Dernier mois", numeric: true, sortValue: (r) => r.lastAmount, render: (r) => {
                  const d = r.previousAmount != null ? r.lastAmount - r.previousAmount : null;
                  return (
                    <span className="inline-flex flex-col items-end">
                      <Money value={r.lastAmount} />
                      {d != null && Math.abs(d) >= 0.5 && (
                        <span className={`text-caption ${d > 0 ? "text-negative" : "text-positive"}`}>
                          {d > 0 ? "+" : "−"}<Money value={Math.abs(d)} digits={0} /> vs mois précédent{r.previousAmount ? ` (${formatPctSmart((d / r.previousAmount) * 100, 0)})` : ""}
                        </span>
                      )}
                    </span>
                  );
                } },
                { key: "next", header: "Prochaine échéance", sortValue: (r) => r.nextExpected.year * 12 + r.nextExpected.month, render: (r) => <span className="text-gray-700">{monthLabel(r.nextExpected)}</span> },
                { key: "seen", header: "Présence (12 mois)", hideOnMobile: true, sortValue: (r) => r.monthsSeen / r.span, render: (r) => <Presence r={r} end={{ year, month }} /> },
                { key: "annual", header: "Par an", numeric: true, sortValue: (r) => r.annual, render: (r) => <Money value={r.annual} /> },
                { key: "actions", header: "", render: (r) => <RowMenu label={`Actions pour ${displayCategory(r.name)}`} actions={[{ label: "Marquer comme non récurrente", icon: "hide", onClick: () => setHidden(r, true) }]} /> },
              ]}
              total={{ label: "Total", cells: { typical: <Money value={recurring.reduce((x, r) => x + r.typical, 0)} />, annual: <Money value={recurringAnnual} /> } }}
            />
          </div>
        )}
        {hidden.length > 0 && (
          <div className="mt-4 text-small">
            <button type="button" className="text-muted hover:text-ink" aria-expanded={showHidden} onClick={() => setShowHidden((v) => !v)}>
              {showHidden ? "Masquer" : "Afficher"} les charges marquées non récurrentes ({hidden.length})
            </button>
            {showHidden && (
              <ul className="mt-2 divide-y divide-line border-y border-line">
                {hidden.map((r) => (
                  <li key={keyOf(r)} className="py-2 flex items-center justify-between gap-3">
                    <span>{displayCategory(r.name)} <span className="text-muted">· <Money value={r.typical} /> habituellement</span></span>
                    <button type="button" className="text-accent-strong hover:underline" onClick={() => setHidden(r, false)}>Compter à nouveau</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
