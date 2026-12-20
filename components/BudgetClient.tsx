"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Money } from "@/components/BlurToggle";
import StatTile from "@/components/StatTile";
import MonthYearPicker from "@/components/MonthYearPicker";
import { PageSkeleton, EmptyState, ErrorState } from "@/components/ui/States";
import { Entry } from "@/lib/aggregate";
import { MONTH_LABELS } from "@/lib/categories";
import { POSITIVE, NEGATIVE, GOLD, INK } from "@/lib/theme";
import { BudgetRow, computeBudgetRows, budgetTotals, detectRecurring, suggestBudget } from "@/lib/budget";
import { downloadCsv } from "@/lib/csv";

const now = new Date();
const STATUS_COLOR = { none: "#9aa5b4", ok: POSITIVE, warn: GOLD, over: NEGATIVE } as const;
const STATUS_LABEL = { none: "Sans budget", ok: "Dans le budget", warn: "Proche de la limite", over: "Dépassé" } as const;

export default function BudgetClient() {
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [categories, setCategories] = useState<any[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true); setError(null);
    Promise.all([
      fetch("/api/categories").then((r) => { if (!r.ok) throw new Error(); return r.json(); }),
      fetch("/api/entries").then((r) => { if (!r.ok) throw new Error(); return r.json(); }),
    ])
      .then(([c, e]) => { setCategories(c); setEntries(e); })
      .catch(() => setError("Impossible de charger vos données. Vérifiez votre connexion puis réessayez."))
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const rows = useMemo(() => computeBudgetRows(entries, categories, year, month), [entries, categories, year, month]);
  const totals = useMemo(() => budgetTotals(rows), [rows]);
  const recurring = useMemo(() => detectRecurring(entries, year, month), [entries, year, month]);
  const recurringAnnual = recurring.reduce((s, r) => s + r.annual, 0);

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

  if (loading) return <PageSkeleton />;
  if (error && categories.length === 0) return <ErrorState message={error} onRetry={load} />;
  const hasExpenseCats = categories.some((c) => c.group === "fixes" || c.group === "variables");

  const sections: { key: "fixes" | "variables"; label: string }[] = [
    { key: "fixes", label: "Dépenses fixes" },
    { key: "variables", label: "Dépenses variables" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Budget</h1>
          <p className="text-sm text-gray-500">Budget prévu et dépenses réelles de {MONTH_LABELS[month - 1]} {year}</p>
        </div>
        <div className="flex items-center gap-2">
          <MonthYearPicker year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />
          <button onClick={exportBudget} disabled={rows.length === 0}
            className="text-sm px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50 disabled:opacity-40">
            Exporter CSV
          </button>
        </div>
      </div>

      {error && <ErrorState message={error} />}

      {!hasExpenseCats ? (
        <EmptyState title="Aucune catégorie de dépense" hint="Ajoutez vos dépenses dans l'onglet Saisie pour pouvoir fixer des budgets." />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatTile label="Budget total" value={totals.totalBudget} />
            <StatTile label="Dépensé (catégories budgétées)" value={totals.actualBudgeted} />
            <StatTile label={totals.remaining >= 0 ? "Reste à dépenser" : "Dépassement"} value={Math.abs(totals.remaining)} />
            <StatTile label="Dépenses sans budget" value={totals.actualUnbudgeted} />
          </div>

          {suggestionCount > 0 && (
            <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-gray-600">
                {suggestionCount} catégorie{suggestionCount > 1 ? "s" : ""} sans budget ont un historique : proposition = médiane des 3 mois précédents.
              </p>
              <button onClick={fillSuggestions} className="text-sm px-3 py-1.5 rounded-lg bg-[#12233F] text-white hover:opacity-90">
                Appliquer les suggestions
              </button>
            </div>
          )}

          {sections.map((sec) => {
            const secRows = rows.filter((r) => r.group === sec.key);
            if (secRows.length === 0) return null;
            return (
              <section key={sec.key} className="card overflow-hidden" aria-label={sec.label}>
                <h2 className="px-5 py-3 text-sm font-medium border-b border-[var(--border)]">{sec.label}</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs text-gray-500">
                      <tr>
                        <th className="text-left font-normal px-5 py-2">Catégorie</th>
                        <th className="text-right font-normal px-3 py-2 w-36">Budget</th>
                        <th className="text-right font-normal px-3 py-2">Réel</th>
                        <th className="font-normal px-3 py-2 w-48 hidden md:table-cell">Utilisation</th>
                        <th className="text-right font-normal px-5 py-2">Écart</th>
                      </tr>
                    </thead>
                    <tbody>
                      {secRows.map((r) => <Row key={r.id} r={r} saving={savingId === r.id} onSave={saveBudget} />)}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}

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
        </>
      )}
    </div>
  );
}

function Row({ r, saving, onSave }: { r: BudgetRow; saving: boolean; onSave: (id: string, v: string) => void }) {
  const color = STATUS_COLOR[r.status];
  const width = r.pct != null ? Math.min(r.pct, 100) : 0;
  return (
    <tr className="border-t border-[var(--border)]">
      <td className="px-5 py-2.5">{r.name}</td>
      <td className="px-3 py-2.5 text-right">
        <div className="inline-flex items-center gap-1">
          <input
            key={`${r.id}-${r.budget}`}
            type="number" inputMode="decimal" step="1" min="0" placeholder="—"
            defaultValue={r.budget ?? ""}
            aria-label={`Budget mensuel pour ${r.name}`}
            onBlur={(e) => onSave(r.id, e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
            className="no-spinner w-24 text-right border border-gray-300 rounded-lg px-2 py-1 text-sm"
          />
          <span className="text-gray-400 text-xs">€</span>
        </div>
        {saving && <span className="sr-only">Enregistrement…</span>}
      </td>
      <td className="px-3 py-2.5 text-right"><Money value={r.actual} /></td>
      <td className="px-3 py-2.5 hidden md:table-cell">
        <div className="h-2 rounded-full bg-gray-100 overflow-hidden" role="img"
          aria-label={r.pct != null ? `${r.pct.toFixed(0)} % du budget utilisé — ${STATUS_LABEL[r.status]}` : STATUS_LABEL[r.status]}>
          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${width}%`, background: color }} />
        </div>
      </td>
      <td className="px-5 py-2.5 text-right whitespace-nowrap" style={{ color: r.diff == null ? undefined : r.diff < 0 ? NEGATIVE : INK }}>
        {r.diff == null ? <span className="text-gray-400">—</span> : (
          <>
            {r.diff < 0 ? "−" : ""}<Money value={Math.abs(r.diff)} />
            <span className="sr-only"> {STATUS_LABEL[r.status]}</span>
          </>
        )}
      </td>
    </tr>
  );
}
