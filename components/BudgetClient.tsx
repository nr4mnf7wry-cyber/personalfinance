"use client";

import { num } from "@/lib/format";
import { useEffect, useMemo, useState } from "react";
import { Money } from "@/components/BlurToggle";
import { PrimaryKpi, KpiRow } from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import Button from "@/components/ui/Button";
import MonthYearPicker from "@/components/MonthYearPicker";
import { PageSkeleton, EmptyState, ErrorState } from "@/components/ui/States";
import { MONTH_LABELS } from "@/lib/categories";
import { POSITIVE, NEGATIVE, GOLD, INK, UNKNOWN } from "@/lib/theme";
import { BudgetRow, computeBudgetRows, budgetTotals, suggestBudget } from "@/lib/budget";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePeriod } from "@/lib/usePeriod";
import AccountsClient from "@/components/AccountsClient";
import { downloadCsv } from "@/lib/csv";

const STATUS_COLOR = { none: UNKNOWN, ok: POSITIVE, warn: GOLD, over: NEGATIVE } as const;
const STATUS_LABEL = { none: "Sans budget", ok: "Dans le budget", warn: "Proche de la limite", over: "Dépassé" } as const;

export default function BudgetClient() {
  const { year, month, setPeriod } = usePeriod();
  const snap = useWealthSnapshot();
  const entries = snap.entries;
  // Copie locale des catégories : les budgets modifiés ici s'affichent immédiatement
  const [categories, setCategories] = useState<any[]>([]);
  useEffect(() => { setCategories(snap.categories); }, [snap.categories]);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const rows = useMemo(() => computeBudgetRows(entries, categories, year, month), [entries, categories, year, month]);
  const totals = useMemo(() => budgetTotals(rows), [rows]);
  // Revenus du mois précédent = montant à répartir pour ce mois (même règle que la répartition par compte)
  const incomeToAllocate = useMemo(() => {
    const py = month === 1 ? year - 1 : year, pm = month === 1 ? 12 : month - 1;
    return snap.monthTotals.find((t) => t.year === py && t.month === pm)?.revenus ?? null;
  }, [snap.monthTotals, year, month]);

  async function saveBudget(id: string, raw: string) {
    const value = raw.trim() === "" ? null : Number(raw.replace(",", "."));
    if (value !== null && (Number.isNaN(value) || value < 0)) return;
    const prev = categories.find((c) => c.id === id)?.monthlyBudget ?? null;
    if (value === prev) return;
    setCategories((cs) => cs.map((c) => (c.id === id ? { ...c, monthlyBudget: value } : c)));
    setSavingId(id);
    const res = await fetch(`/api/categories/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ monthlyBudget: value }),
    });
    setSavingId(null);
    if (!res.ok) { setCategories((cs) => cs.map((c) => (c.id === id ? { ...c, monthlyBudget: prev } : c))); setError("L'enregistrement du budget a échoué."); }
  }

  async function fillSuggestions() {
    const todo = rows
      .filter((r) => r.budget == null)
      .map((r) => ({ id: r.id, v: suggestBudget(entries, categories.find((c) => c.id === r.id), year, month) }))
      .filter((x) => x.v != null) as { id: string; v: number }[];
    await Promise.all(todo.map((x) => saveBudget(x.id, String(x.v))));
  }
  const suggestionCount = rows.filter((r) => r.budget == null && suggestBudget(entries, categories.find((c) => c.id === r.id), year, month) != null).length;

  function exportBudget() {
    downloadCsv(`budget-${year}-${String(month).padStart(2, "0")}.csv`, [
      ["Groupe", "Catégorie", "Budget", "Réel", "Écart", "Utilisation %"],
      ...rows.map((r) => [r.group, r.name, r.budget ?? "", r.actual, r.diff ?? "", r.pct != null ? r.pct.toFixed(1) : ""]),
    ]);
  }

  if (snap.loading) return <PageSkeleton />;
  if (snap.error) return <ErrorState message={snap.error} onRetry={snap.refresh} />;
  const hasExpenseCats = categories.some((c) => c.group === "fixes" || c.group === "variables");

  const sections: { key: "fixes" | "variables"; label: string }[] = [
    { key: "fixes", label: "Dépenses fixes" },
    { key: "variables", label: "Dépenses variables" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Budget du mois" subtitle={`${MONTH_LABELS[month - 1]} ${year} · prévu, réel et répartition du revenu`}>
        <MonthYearPicker year={year} month={month} onChange={setPeriod} />
        <Button onClick={exportBudget} disabled={rows.length === 0}>Exporter CSV</Button>
      </PageHeader>

      {error && <ErrorState message={error} />}

      {!hasExpenseCats ? (
        <EmptyState title="Aucune catégorie de dépense" hint="Ajoutez vos dépenses dans l'onglet Saisie pour pouvoir fixer des budgets." />
      ) : (
        <>
          {/* Plan financier du mois : une position principale, le reste en indicateurs secondaires */}
          <section aria-label="Position du mois">
            <PrimaryKpi
              label={totals.totalBudget === 0 ? "Dépenses du mois" : totals.remaining >= 0 ? "Reste à dépenser" : "Dépassement du budget"}
              value={totals.totalBudget === 0 ? totals.actualTotal : Math.abs(totals.remaining)}
              note={totals.totalBudget === 0 ? "Aucun budget défini : saisissez un montant prévu par catégorie ci-dessous." : `sur ${new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(totals.totalBudget)} budgétés`}
            />
            <KpiRow items={[
              { label: `Revenus à répartir (${MONTH_LABELS[(month === 1 ? 12 : month - 1) - 1].toLowerCase()})`, value: incomeToAllocate },
              { label: "Budget prévu", value: totals.totalBudget },
              { label: "Dépensé (budgété)", value: totals.actualBudgeted, tone: totals.remaining < 0 ? "negative" : undefined },
              { label: "Dépenses hors budget", value: totals.actualUnbudgeted },
            ]} />
          </section>

          {suggestionCount > 0 && (
            <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-gray-600">
                {suggestionCount} catégorie{suggestionCount > 1 ? "s" : ""} sans budget ont un historique : proposition = médiane des 3 mois précédents.
              </p>
              <button onClick={fillSuggestions} className="text-sm px-3 py-1.5 rounded-lg bg-ink text-white hover:opacity-90">
                Appliquer les suggestions
              </button>
            </div>
          )}

          {sections.map((sec) => {
            const secRows = rows.filter((r) => r.group === sec.key);
            if (secRows.length === 0) return null;
            return (
              <section key={sec.key} className="card overflow-hidden" aria-label={sec.label}>
                <h2 className="px-5 py-3 text-sm font-semibold border-b border-line">{sec.label}</h2>
                <div role="table" aria-label={sec.label} className="text-sm">
                  <div role="row" className="hidden sm:grid grid-cols-[1fr_128px_112px_160px_112px] gap-3 px-5 py-2 text-xs text-muted border-b border-line">
                    <span role="columnheader">Catégorie</span>
                    <span role="columnheader" className="text-right">Budget</span>
                    <span role="columnheader" className="text-right">Réel</span>
                    <span role="columnheader">Utilisation</span>
                    <span role="columnheader" className="text-right">Écart</span>
                  </div>
                  {secRows.map((r) => <Row key={r.id} r={r} saving={savingId === r.id} onSave={saveBudget} />)}
                </div>
              </section>
            );
          })}

          <section id="repartition" className="space-y-3" aria-label="Répartition par compte">
            <h2 className="text-lg font-semibold">Répartition par compte</h2>
            <AccountsClient year={year} month={month} categories={categories} entries={entries} monthTotals={snap.monthTotals} onRefresh={snap.refresh} />
          </section>
        </>
      )}
    </div>
  );
}

function Row({ r, saving, onSave }: { r: BudgetRow; saving: boolean; onSave: (id: string, v: string) => void }) {
  const color = STATUS_COLOR[r.status];
  const width = r.pct != null ? Math.min(r.pct, 100) : 0;
  const diff = r.diff == null ? <span className="text-gray-400">—</span> : (
    <span style={{ color: r.diff < 0 ? NEGATIVE : INK }} className="tabular-nums">
      {r.diff < 0 ? "−" : ""}<Money value={Math.abs(r.diff)} /><span className="sr-only"> {STATUS_LABEL[r.status]}</span>
    </span>
  );
  const bar = (
    <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden" role="img"
      aria-label={r.pct != null ? `${num(r.pct, 0)} % du budget utilisé — ${STATUS_LABEL[r.status]}` : STATUS_LABEL[r.status]}>
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${width}%`, background: color }} />
    </div>
  );
  return (
    <div role="row" className="border-t border-line first:border-t-0 px-4 sm:px-5 py-3 sm:py-2.5 grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_128px_112px_160px_112px] gap-x-3 gap-y-2 items-center">
      <span role="cell" className="text-ink truncate">{r.name}</span>
      <span role="cell" className="sm:text-right">
        <span className="inline-flex items-center gap-1">
          <input
            key={`${r.id}-${r.budget}`}
            type="number" inputMode="decimal" step="1" min="0" placeholder="—"
            defaultValue={r.budget ?? ""}
            aria-label={`Budget mensuel pour ${r.name}`}
            onBlur={(e) => onSave(r.id, e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
            className="no-spinner w-24 text-right border border-gray-300 rounded-lg px-2 py-1.5 text-sm tabular-nums"
          />
          <span className="text-muted text-xs">€</span>
        </span>
        {saving && <span className="sr-only">Enregistrement…</span>}
      </span>
      <span role="cell" className="hidden sm:block text-right tabular-nums"><Money value={r.actual} /></span>
      <span role="cell" className="hidden sm:block">{bar}</span>
      <span role="cell" className="hidden sm:block text-right">{diff}</span>
      {/* mobile : réel, barre et écart sous la ligne */}
      <div className="sm:hidden col-span-2 space-y-1.5">
        {bar}
        <div className="flex justify-between text-xs text-muted">
          <span>Réel <span className="text-ink tabular-nums"><Money value={r.actual} /></span></span>
          <span>{r.diff != null && r.diff < 0 ? "Dépassement " : r.diff != null ? "Reste " : ""}{diff}</span>
        </div>
      </div>
    </div>
  );
}
