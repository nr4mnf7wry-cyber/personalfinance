"use client";

import { useMemo, useState } from "react";
import Amount from "@/components/ui/Amount";
import DataTable from "@/components/ui/DataTable";
import InfoTip from "@/components/ui/InfoTip";
import { PrimaryKpi } from "@/components/ui/Kpi";
import MonthYearPicker from "@/components/ui/MonthYearPicker";
import PageHeader from "@/components/ui/PageHeader";
import RowMenu from "@/components/ui/RowMenu";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { detectRecurring, type RecurringItem } from "@/lib/budget/budget";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/budget/categories";
import { displayCategory } from "@/lib/budget/categoryNames";
import { formatPctSmart } from "@/lib/format";
import { usePeriod } from "@/lib/hooks/usePeriod";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/budget";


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
      <PageHeader title={msg("budget.recurringClient.charges_recurrentes")} subtitle={`Sur les 12 mois jusqu'à ${MONTH_LABELS[month - 1].toLowerCase()} ${year}`}>
        <MonthYearPicker year={year} month={month} onChange={setPeriod} />
      </PageHeader>

      {recurring.length > 0 && (
        <PrimaryKpi label={msg("budget.recurringClient.charges_recurrentes_par_mois")} value={recurringAnnual / 12}
          note={<>{msg("budget.recurringClient.soit")}<Amount value={recurringAnnual} digits={0} /> par an · {recurring.length} charge{recurring.length > 1 ? "s" : ""}</>} />
      )}

      <section aria-labelledby="h-rec">
        <h2 id="h-rec" className="text-h2 text-ink flex items-center gap-1">{msg("budget.recurringClient.charges_detectees")}<InfoTip concept="recurrents" /></h2>
        {recurring.length === 0 ? (
          <p className="text-small text-muted">{msg("budget.recurringClient.pas_encore_assez_d")}</p>
        ) : (
          <div className="mt-3">
            <DataTable
              caption={msg("budget.recurringClient.charges_recurrentes_detectees")}
              rows={recurring}
              rowKey={keyOf}
              defaultSort={{ key: "annual", dir: "desc" }}
              columns={[
                { key: "name", header: "Catégorie", primary: true, sortValue: (r) => displayCategory(r.name), render: (r) => displayCategory(r.name) },
                { key: "typical", header: "Montant habituel", numeric: true, sortValue: (r) => r.typical, render: (r) => <Amount value={r.typical} /> },
                { key: "last", header: "Dernier mois", numeric: true, sortValue: (r) => r.lastAmount, render: (r) => {
                  const d = r.previousAmount != null ? r.lastAmount - r.previousAmount : null;
                  return (
                    <span className="inline-flex flex-col items-end">
                      <Amount value={r.lastAmount} />
                      {d != null && Math.abs(d) >= 0.5 && (
                        <span className={`text-caption ${d > 0 ? "text-negative" : "text-positive"}`}>
                          {d > 0 ? "+" : "−"}<Amount value={Math.abs(d)} digits={0} /> vs mois précédent{r.previousAmount ? ` (${formatPctSmart((d / r.previousAmount) * 100, 0)})` : ""}
                        </span>
                      )}
                    </span>
                  );
                } },
                { key: "next", header: "Prochaine échéance", sortValue: (r) => r.nextExpected.year * 12 + r.nextExpected.month, render: (r) => <span className="text-gray-700">{monthLabel(r.nextExpected)}</span> },
                { key: "seen", header: "Présence (12 mois)", hideOnMobile: true, sortValue: (r) => r.monthsSeen / r.span, render: (r) => <Presence r={r} end={{ year, month }} /> },
                { key: "annual", header: "Par an", numeric: true, sortValue: (r) => r.annual, render: (r) => <Amount value={r.annual} /> },
                { key: "actions", header: "", render: (r) => <RowMenu label={`Actions pour ${displayCategory(r.name)}`} actions={[{ label: msg("budget.recurringClient.marquer_comme_non_recurrente"), icon: "hide", onClick: () => setHidden(r, true) }]} /> },
              ]}
              total={{ label: msg("budget.patrimoineEnsemble.total"), cells: { typical: <Amount value={recurring.reduce((x, r) => x + r.typical, 0)} />, annual: <Amount value={recurringAnnual} /> } }}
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
                    <span>{displayCategory(r.name)} <span className="text-muted">· <Amount value={r.typical} />{msg("budget.recurringClient.habituellement")}</span></span>
                    <button type="button" className="text-accent-strong hover:underline" onClick={() => setHidden(r, false)}>{msg("budget.recurringClient.compter_a_nouveau")}</button>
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
