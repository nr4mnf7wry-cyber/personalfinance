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
import { NEGATIVE, INK, UNKNOWN, CAUTION } from "@/lib/theme";
import InfoTip from "@/components/ui/InfoTip";
import CategoryCleanup from "@/components/CategoryCleanup";
import { usePreferences } from "@/lib/usePreferences";
import { displayCategory } from "@/lib/categoryNames";
import { BudgetRow, computeBudgetRows, budgetTotals, suggestBudget } from "@/lib/budget";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePeriod } from "@/lib/usePeriod";
import AccountsClient from "@/components/AccountsClient";
import { downloadCsv } from "@/lib/csv";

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
  // Lecture par défaut ; « Modifier le budget » rend les montants éditables
  const [editing, setEditing] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const { prefs, update: updatePrefs } = usePreferences();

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
      ...rows.map((r) => [r.group === "fixes" ? "Dépenses fixes" : "Dépenses variables", r.name, r.budget ?? "", r.actual, r.diff ?? "", r.pct != null ? r.pct.toFixed(1) : ""]),
    ]);
  }

  if (snap.loading) return <PageSkeleton />;
  if (snap.error) return <ErrorState message={snap.error} onRetry={snap.refresh} />;
  const hasExpenseCats = categories.some((c) => c.group === "fixes" || c.group === "variables");
  const prevLabel = MONTH_LABELS[(month === 1 ? 12 : month - 1) - 1].toLowerCase();
  const curLabel = MONTH_LABELS[month - 1].toLowerCase();
  const usedPct = totals.totalBudget > 0 ? (totals.actualBudgeted / totals.totalBudget) * 100 : null;

  const sections: { key: "fixes" | "variables"; label: string }[] = [
    { key: "fixes", label: "Dépenses fixes" },
    { key: "variables", label: "Dépenses variables" },
  ];
  // Catégories sans budget ni dépense ce mois : regroupées et repliées
  const inactive = rows.filter((r) => r.budget == null && r.actual === 0);
  const activeRows = rows.filter((r) => !(r.budget == null && r.actual === 0));
  // Échelle commune des barres : 100 % = repère ; un dépassement se dessine au-delà (jusqu'à 200 %)
  const scaleMax = Math.min(Math.max(100, ...activeRows.map((r) => r.pct ?? 0)), 200);

  return (
    <div className="space-y-8">
      <PageHeader title="Budget du mois" subtitle={`${MONTH_LABELS[month - 1]} ${year} · prévu, réel et répartition du revenu`}
        menu={[
          { label: "Exporter en CSV", onClick: exportBudget },
          { label: "Harmoniser les noms de catégories", onClick: () => setCleanupOpen(true) },
          { label: "Saisir les dépenses du mois", href: "/input" },
        ]}>
        <MonthYearPicker year={year} month={month} onChange={setPeriod} />
        {hasExpenseCats && (
          <Button variant={editing ? "primary" : "secondary"} aria-pressed={editing} onClick={() => setEditing((e) => !e)}>
            {editing ? "Terminer" : "Modifier le budget"}
          </Button>
        )}
      </PageHeader>

      <CategoryCleanup categories={categories} prefs={prefs} update={updatePrefs} onDone={snap.refresh} forceOpen={cleanupOpen} onClose={() => setCleanupOpen(false)} />

      {error && <ErrorState message={error} />}

      {!hasExpenseCats ? (
        <EmptyState title="Aucune catégorie de dépense" hint="Ajoutez vos dépenses dans l'onglet Saisie pour pouvoir fixer des budgets." />
      ) : (
        <>
          <section aria-label="Position du mois">
            <PrimaryKpi
              label={totals.totalBudget === 0 ? "Dépenses du mois" : totals.remaining >= 0 ? "Reste à dépenser" : "Dépassement du budget"}
              value={totals.totalBudget === 0 ? totals.actualTotal : Math.abs(totals.remaining)}
              note={totals.totalBudget === 0 ? "Aucun budget défini : cliquez sur « Modifier le budget » pour fixer un montant par catégorie." : <>sur <Money value={totals.totalBudget} /> budgétés{totals.overCount > 0 && ` · ${totals.overCount} catégorie${totals.overCount > 1 ? "s" : ""} au-delà`}</>}
            />
            <p className="text-small text-muted mt-2 flex items-center gap-1 flex-wrap">
              Revenus de {prevLabel} répartis sur {curLabel} : {incomeToAllocate != null ? <Money value={incomeToAllocate} /> : <span>non saisis</span>}
              <InfoTip text={`Le salaire reçu en ${prevLabel} finance les dépenses de ${curLabel} : c'est ce montant qui est réparti entre vos postes (même règle que la répartition par compte).`} />
            </p>
            <KpiRow items={[
              { label: "Budget prévu", value: totals.totalBudget },
              { label: "Dépensé (catégories budgétées)", value: totals.actualBudgeted, tone: totals.remaining < 0 ? "negative" : undefined },
              { label: "Dépenses hors budget", value: totals.actualUnbudgeted },
              { label: "Budget utilisé", value: usedPct, isPct: true },
            ]} />
          </section>

          {editing && suggestionCount > 0 && (
            <div className="rounded-lg border border-line bg-surface p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-small text-gray-700">
                {suggestionCount} catégorie{suggestionCount > 1 ? "s" : ""} sans budget ont un historique : proposition = médiane des 3 mois précédents.
              </p>
              <Button variant="secondary" onClick={fillSuggestions}>Appliquer les suggestions</Button>
            </div>
          )}

          {sections.map((sec) => {
            const secRows = activeRows.filter((r) => r.group === sec.key);
            if (secRows.length === 0) return null;
            const sub = budgetTotals(secRows);
            return (
              <section key={sec.key} className="card overflow-hidden" aria-label={sec.label}>
                <h2 className="px-5 py-3 text-h3 text-ink border-b border-line">{sec.label}</h2>
                <div role="table" aria-label={sec.label} className="text-sm">
                  <div role="row" className="hidden sm:grid grid-cols-[minmax(0,1fr)_120px_112px_200px_120px] gap-3 px-5 py-2 text-caption text-muted border-b border-line">
                    <span role="columnheader">Catégorie</span>
                    <span role="columnheader" className="text-right">Budget</span>
                    <span role="columnheader" className="text-right">Réel</span>
                    <span role="columnheader">Utilisation</span>
                    <span role="columnheader" className="text-right">Écart<InfoTip text="Budget − réel : « + » il reste de la marge, « − » dépassement." /></span>
                  </div>
                  {secRows.map((r) => <Row key={r.id} r={r} saving={savingId === r.id} onSave={saveBudget} editing={editing} scaleMax={scaleMax} />)}
                  <SubtotalRow label={`Sous-total ${sec.label.toLowerCase()}`} budget={sub.totalBudget} actual={secRows.reduce((x, r) => x + r.actual, 0)} diff={sub.totalBudget > 0 ? sub.remaining : null} />
                </div>
              </section>
            );
          })}

          <div className="rounded-lg border border-line bg-surface">
            <SubtotalRow label="Total des dépenses" budget={totals.totalBudget} actual={totals.actualTotal} diff={totals.totalBudget > 0 ? totals.remaining : null} strong />
          </div>

          {inactive.length > 0 && (
            <details className="text-small" open={editing}>
              <summary className="cursor-pointer text-muted hover:text-ink">Catégories sans activité ce mois ({inactive.length})</summary>
              <div role="table" aria-label="Catégories sans activité" className="mt-2 rounded-lg border border-line bg-surface">
                {inactive.map((r) => <Row key={r.id} r={r} saving={savingId === r.id} onSave={saveBudget} editing={editing} scaleMax={scaleMax} />)}
              </div>
            </details>
          )}

          <section id="repartition" className="space-y-3" aria-label="Répartition par compte">
            <h2 className="text-h2 text-ink">Répartition par compte</h2>
            <AccountsClient year={year} month={month} categories={categories} entries={entries} monthTotals={snap.monthTotals} onRefresh={snap.refresh} />
          </section>
        </>
      )}
    </div>
  );
}

const STATUS_BAR = { none: UNKNOWN, ok: INK, warn: CAUTION, over: NEGATIVE } as const;

function Diff({ diff, status }: { diff: number | null; status?: keyof typeof STATUS_LABEL }) {
  if (diff == null) return <span className="text-muted">—<span className="sr-only">pas de budget</span></span>;
  const zero = Math.abs(diff) < 0.005;
  return (
    <span className={`tabular-nums ${zero ? "text-muted" : diff > 0 ? "text-positive" : "text-negative"}`}>
      {zero ? "" : diff > 0 ? "+" : "−"}<Money value={Math.abs(diff)} />{status && <span className="sr-only"> {STATUS_LABEL[status]}</span>}
    </span>
  );
}

function SubtotalRow({ label, budget, actual, diff, strong }: { label: string; budget: number; actual: number; diff: number | null; strong?: boolean }) {
  return (
    <div role="row" className={`px-4 sm:px-5 py-2.5 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_120px_112px_200px_120px] gap-x-3 items-center border-t border-line bg-gray-50/60 ${strong ? "font-semibold" : "font-medium"}`}>
      <span role="cell" className="text-ink">{label}</span>
      <span role="cell" className="hidden sm:block text-right tabular-nums">{budget > 0 ? <Money value={budget} /> : <span className="text-muted">—</span>}</span>
      <span role="cell" className="text-right tabular-nums"><Money value={actual} /></span>
      <span role="cell" className="hidden sm:block" />
      <span role="cell" className="hidden sm:block text-right"><Diff diff={diff} /></span>
    </div>
  );
}

// Barre d'utilisation : marine < 90 %, ambre de 90 à 100 %, rouge au-delà ; le dépassement se dessine
// après le repère des 100 %. Le pourcentage est écrit à côté (la couleur n'est jamais le seul indice).
function UsageBar({ r, scaleMax }: { r: BudgetRow; scaleMax: number }) {
  if (r.pct == null) return <span className="text-caption text-muted">sans budget</span>;
  const w = (Math.min(r.pct, scaleMax) / scaleMax) * 100;
  const mark = (100 / scaleMax) * 100;
  return (
    <span className="flex items-center gap-2 min-w-0">
      <span className="relative flex-1 h-2 rounded-full bg-gray-100" role="img" aria-label={`${num(r.pct, 0)} % du budget utilisé — ${STATUS_LABEL[r.status]}`}>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${w}%`, background: STATUS_BAR[r.status] }} />
        {scaleMax > 100 && <span aria-hidden="true" className="absolute -top-0.5 -bottom-0.5 w-px bg-ink/60" style={{ left: `${mark}%` }} />}
      </span>
      <span className={`text-caption tabular-nums w-10 text-right ${r.status === "over" ? "text-negative font-medium" : r.status === "warn" ? "text-warning" : "text-muted"}`}>{num(r.pct, 0)} %</span>
    </span>
  );
}

function Row({ r, saving, onSave, editing, scaleMax }: { r: BudgetRow; saving: boolean; onSave: (id: string, v: string) => void; editing: boolean; scaleMax: number }) {
  const name = displayCategory(r.name);
  const budgetCell = editing ? (
    <span className="inline-flex items-center gap-1">
      <input
        key={`${r.id}-${r.budget}`}
        type="number" inputMode="decimal" step="1" min="0" placeholder="—"
        defaultValue={r.budget ?? ""}
        aria-label={`Budget mensuel pour ${name}`}
        onBlur={(e) => onSave(r.id, e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className="no-spinner w-24 text-right border border-gray-300 rounded-lg px-2 py-1.5 text-sm tabular-nums"
      />
      <span className="text-muted text-xs">€</span>
      {saving && <span className="sr-only">Enregistrement…</span>}
    </span>
  ) : r.budget != null ? <span className="tabular-nums"><Money value={r.budget} /></span> : <span className="text-muted">—<span className="sr-only">aucun budget</span></span>;
  return (
    <div role="row" className="border-t border-line first:border-t-0 px-4 sm:px-5 py-3 sm:py-2.5 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_120px_112px_200px_120px] gap-x-3 gap-y-2 items-center">
      <span role="cell" className="text-ink truncate">{name}</span>
      <span role="cell" className="text-right">{budgetCell}</span>
      <span role="cell" className="hidden sm:block text-right tabular-nums"><Money value={r.actual} /></span>
      <span role="cell" className="hidden sm:block"><UsageBar r={r} scaleMax={scaleMax} /></span>
      <span role="cell" className="hidden sm:block text-right"><Diff diff={r.diff} status={r.status} /></span>
      {/* mobile : fiche — barre, réel / budget et écart */}
      <div className="sm:hidden col-span-2 space-y-1.5">
        <UsageBar r={r} scaleMax={scaleMax} />
        <div className="flex justify-between text-xs text-muted">
          <span>Réel <span className="text-ink tabular-nums"><Money value={r.actual} /></span></span>
          <span>{r.diff != null && r.diff < 0 ? "Dépassement " : r.diff != null ? "Reste " : ""}<Diff diff={r.diff} /></span>
        </div>
      </div>
    </div>
  );
}
