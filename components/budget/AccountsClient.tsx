"use client";


import { useEffect, useMemo, useState } from "react";
import { PieChart, Pie, Cell, Tooltip, Legend } from "recharts";
import { MoneyTooltip } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import OwnerPicker, { useOwnerField } from "@/components/couple/OwnerPicker";
import { OwnerMark } from "@/components/couple/Rings";
import Amount from "@/components/ui/Amount";
import { useConfirm } from "@/components/ui/Dialog";
import { fieldBase } from "@/components/ui/Field";
import { PageSkeleton } from "@/components/ui/States";
import { getJson, sendJson } from "@/lib/api";
import { GROUP_LABELS, MONTH_LABELS } from "@/lib/budget/categories";
import { activeView } from "@/lib/couple/client";
import type { Owner } from "@/lib/couple/names";
import { Entry, MonthTotals } from "@/lib/finance/aggregate";
import { msg } from "@/lib/i18n/budget";
import { CATEGORICAL_PALETTE } from "@/lib/theme";

type Account = {
  id: string;
  name: string;
  categoryIds: string[];
  balance: number;
  allocationPct: number | null;
  monthlyBudget: number | null;
  order: number;
  ownerId?: string | null; // compte à deux
};

const emptyForm = { name: "", balance: "", allocationPct: "", monthlyBudget: "", categoryIds: [] as string[] };

// Répartition du revenu entre comptes (enveloppes). Intégrée à Budget → Ce mois :
// la période et les budgets viennent de la page parente (source unique).
export default function AccountsClient({
  year: targetYear, month: targetMonth, categories, entries, monthTotals, onRefresh,
}: {
  year: number;
  month: number;
  categories: any[];
  entries: Entry[];
  monthTotals: MonthTotals[];
  onRefresh: () => void;
}) {
  const confirmDialog = useConfirm();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const own = useOwnerField(undefined); const [owner, setOwner] = useState<Owner | undefined>(undefined); const [ownerErr, setOwnerErr] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  // Mois préparé (X) ; la base est toujours le mois précédent (X-1)
  const refMonth = targetMonth === 1 ? 12 : targetMonth - 1;
  const refYear = targetMonth === 1 ? targetYear - 1 : targetYear;

  function refetch() {
    return getJson("/api/accounts").then((data) => { setAccounts(data); setLoading(false); });
  }
  useEffect(() => {
    refetch();
    // Retour sur l'onglet : on recharge (montants modifiés dans la Saisie entre-temps)
    function onFocus() { onRefresh(); refetch(); }
    function onVisibility() { if (!document.hidden) onFocus(); }
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refTotals = monthTotals.find((t) => t.year === refYear && t.month === refMonth);
  const montantAAllouer = refTotals?.revenus ?? 0;

  // Catégories cochables : celles de la saisie (fixes, variables, épargne), actives ou non
  const selectableCategories = useMemo(
    () => categories.filter((c) => c.group === "fixes" || c.group === "variables" || c.group === "epargne")
      .sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name)),
    [categories]
  );

  function startEdit(a: Account) {
    setOwner(a.ownerId ?? null);
    setEditingId(a.id);
    setForm({
      name: a.name, balance: String(a.balance),
      allocationPct: a.allocationPct != null ? String(a.allocationPct) : "",
      monthlyBudget: a.monthlyBudget != null ? String(a.monthlyBudget) : "",
      categoryIds: a.categoryIds ?? [],
    });
    setShowForm(true);
  }
  function cancelForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm); setOwner(undefined); setOwnerErr(false);
  }

  function toggleCategory(id: string) {
    setForm((f) => ({
      ...f,
      categoryIds: f.categoryIds.includes(id) ? f.categoryIds.filter((c) => c !== id) : [...f.categoryIds, id],
    }));
  }

  // Les comptes stockent des IDs de catégories (stables en cas de renommage) ;
  // on les résout ici vers les catégories ACTUELLES.
  function resolveCategories(a: Account) {
    const found = (a.categoryIds ?? []).map((id) => categories.find((c) => c.id === id)).filter(Boolean) as any[];
    return { found, missing: (a.categoryIds ?? []).length - found.length };
  }
  function categoryLabel(a: Account) {
    const { found, missing } = resolveCategories(a);
    if ((a.categoryIds ?? []).length === 0) return null;
    const txt = found.map((c) => c.name).join(", ");
    return missing > 0 ? `${txt}${txt ? " " : ""}(${missing} supprimée${missing > 1 ? "s" : ""})` : txt;
  }

  useEffect(() => {
    setOverrides({});
  }, [targetMonth, targetYear]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name) return;
    if (own.needed && owner === undefined) { setOwnerErr(true); return; }
    const body = JSON.stringify({ ...own.body(owner),
      name: form.name,
      categoryIds: form.categoryIds,
      balance: form.balance ? Number(form.balance) : 0,
      allocationPct: form.allocationPct ? Number(form.allocationPct) : null,
      monthlyBudget: form.monthlyBudget ? Number(form.monthlyBudget) : null,
    });
    const res = editingId
      ? await fetch(`/api/accounts/${editingId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body })
      : await fetch("/api/accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    if (res.ok) { cancelForm(); refetch(); }
  }

  async function handleDelete(id: string) {
    if (!(await confirmDialog({ title: msg("budget.accountsClient.supprimer_ce_compte"), confirmLabel: "Supprimer", danger: true }))) return;
    await sendJson(`/api/accounts/${id}`, "DELETE");
    refetch();
  }

  async function handleQuickBalance(a: Account, value: string) {
    const num = Number(value);
    if (Number.isNaN(num) || num === a.balance) return;
    await sendJson(`/api/accounts/${a.id}`, "PATCH", { balance: num });
    refetch();
  }

  // Montant suggéré = somme du mois de référence choisi pour les catégories cochées sur
  // ce compte. Si aucune catégorie n'est cochée, on retombe sur le budget manuel.
  function suggestedAmount(a: Account): number {
    if (!a.categoryIds || a.categoryIds.length === 0) return a.monthlyBudget ?? 0;
    const { found } = resolveCategories(a);
    // Plan unique : le budget de la catégorie s'il est défini, sinon le réel du mois précédent
    return found.reduce((sum, c) => {
      if (c.monthlyBudget != null) return sum + c.monthlyBudget;
      return sum + entries
        .filter((e) => e.year === refYear && e.month === refMonth && e.category === c.name && e.group === c.group)
        .reduce((x, e) => x + e.amount, 0);
    }, 0);
  }

  function effectiveAmount(a: Account): number {
    return overrides[a.id] ?? suggestedAmount(a);
  }

  async function handleConfirmRepartition() {
    await Promise.all(
      accounts.map((a) => {
        const amount = effectiveAmount(a);
        return sendJson(`/api/accounts/${a.id}`, "PATCH", { monthlyBudget: amount });
      })
    );
    setOverrides({});
    refetch();
  }

  const balanceData = accounts.filter((a) => a.balance > 0).map((a) => ({ name: a.name, value: a.balance }));

  // Solde restant après chaque compte, dans l'ordre d'affichage — comme un chéquier
  let running = montantAAllouer;
  const repartitionRows = accounts.map((a) => {
    const amount = effectiveAmount(a);
    const before = running;
    running -= amount;
    return { account: a, amount, before, after: running };
  });
  const soldeFinal = running;

  if (loading) return <PageSkeleton />;

  return (
    <div id="comptes" className="space-y-10 scroll-mt-28">
      {/* Répartition du mois */}
      {accounts.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Répartition pour {MONTH_LABELS[targetMonth - 1]} {targetYear}</h2>
              <p className="text-sm text-gray-500">
                Pour chaque compte : somme des budgets des catégories cochées (à défaut, leur réel de {MONTH_LABELS[refMonth - 1]} {refYear}). À répartir : revenus de {MONTH_LABELS[refMonth - 1]} {refYear}. Ajustable.
              </p>
            </div>
          </div>
          <div className="card overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-left text-gray-500">
                  <th className="px-4 py-2">{msg("budget.accountsClient.compte")}</th>
                  <th className="px-4 py-2">{msg("budget.accountsClient.categories_couvertes")}</th>
                  <th className="px-4 py-2 text-right">{msg("budget.accountsClient.montant_a_virer")}</th>
                  <th className="px-4 py-2 text-right">{msg("budget.accountsClient.solde_restant")}</th>
                </tr>
              </thead>
              <tbody>
                <tr className="bg-cream/60">
                  <td className="px-4 py-2 font-medium" colSpan={3}>{msg("budget.accountsClient.montant_a_allouer")}</td>
                  <td className="px-4 py-2 text-right font-medium"><Amount value={montantAAllouer} /></td>
                </tr>
                {repartitionRows.map(({ account: a, amount, after }) => (
                  <tr key={a.id} className="border-b border-gray-50">
                    <td className="px-4 py-2 font-medium"><span className="flex items-center gap-2"><OwnerMark owner={a.ownerId ?? null} />{a.name}</span></td>
                    <td className="px-4 py-2 text-gray-500 text-xs max-w-[220px]">
                      {categoryLabel(a) ?? <span className="italic">{msg("budget.accountsClient.budget_manuel")}</span>}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <input
                        type="number" step="0.01"
                        value={overrides[a.id] ?? Math.round(amount)}
                        onChange={(e) => setOverrides((o) => ({ ...o, [a.id]: Number(e.target.value) }))}
                        className={`${fieldBase} px-2 py-1 w-28 text-right tabular-nums`}
                      />
                    </td>
                    <td className={`px-4 py-2 text-right tabular-nums ${after < 0 ? "text-negative" : "text-gray-600"}`}>
                      <Amount value={after} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-medium">
                  <td className="px-4 py-2" colSpan={3}>{msg("budget.accountsClient.solde_non_affecte")}</td>
                  <td className={`px-4 py-2 text-right ${Math.abs(soldeFinal) < 1 ? "text-positive" : soldeFinal < 0 ? "text-negative" : "text-warning"}`}>
                    <Amount value={soldeFinal} />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="flex justify-end">
            <button data-edit onClick={handleConfirmRepartition} className="text-sm bg-ink text-surface hover:bg-gray-800 rounded-lg px-4 py-2 font-medium">
              {msg("budget.accountsClient.enregistrer_la_repartition")}
            </button>
          </div>
        </section>
      )}

      <div className="flex justify-end">
        <button data-edit onClick={() => (showForm ? cancelForm() : setShowForm(true))} className="text-sm border border-line bg-white text-ink hover:bg-gray-50 rounded-lg px-4 py-2 font-medium">
          {showForm ? "Annuler" : "+ Ajouter un compte"}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="card p-4 space-y-4">
          {own.needed && <div className="max-w-sm"><OwnerPicker value={owner} onChange={(o) => { setOwner(o); setOwnerErr(false); }} />{ownerErr && <p role="alert" className="text-small text-negative mt-1">À qui ?</p>}</div>}
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="text-xs text-gray-500 block mb-1">{msg("budget.debtsClient.nom")}</label>
              <input placeholder={msg("budget.accountsClient.ex_compte_courant_belfius")} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={`${fieldBase} px-3 py-1.5 w-48`} required />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">{msg("budget.accountsClient.solde_actuel")}</label>
              <input type="number" step="0.01" value={form.balance} onChange={(e) => setForm((f) => ({ ...f, balance: e.target.value }))} className={`${fieldBase} no-spinner px-3 py-1.5 w-32 text-right`} />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">{msg("budget.accountsClient.budget_manuel_si_aucune")}</label>
              <input type="number" step="0.01" placeholder={msg("budget.accountsClient.ex_200")} value={form.monthlyBudget} onChange={(e) => setForm((f) => ({ ...f, monthlyBudget: e.target.value }))} className={`${fieldBase} no-spinner px-3 py-1.5 w-32 text-right`} />
            </div>
            <button type="submit" className="bg-ink text-surface hover:bg-gray-800 rounded-lg px-4 py-1.5 text-sm font-medium">
              {editingId ? "Enregistrer" : "Ajouter"}
            </button>
          </div>

          <div>
            <label className="text-xs text-gray-500 block mb-2">{msg("budget.accountsClient.categories_de_la_saisie")}</label>
            <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-1 max-h-64 overflow-y-auto border border-gray-100 rounded-lg p-3">
              {selectableCategories.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={form.categoryIds.includes(c.id)} onChange={() => toggleCategory(c.id)} className="accent-[var(--accent)]" />
                  <span>{c.name}</span>
                  <span className="text-xs text-gray-400">({GROUP_LABELS[c.group as keyof typeof GROUP_LABELS]})</span>
                </label>
              ))}
            </div>
          </div>
        </form>
      )}

      <div className="card overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-left text-gray-500">
              <th className="px-4 py-2">{msg("budget.accountsClient.compte")}</th>
              <th className="px-4 py-2">{msg("budget.nav.categories")}</th>
              <th className="px-4 py-2 text-right">{msg("budget.accountsClient.solde")}</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id} className="border-b border-gray-50">
                <td className="px-4 py-2 font-medium"><span className="flex items-center gap-2"><OwnerMark owner={a.ownerId ?? null} />{a.name}</span></td>
                <td className="px-4 py-2 text-gray-500 text-xs max-w-[240px]">
                  {categoryLabel(a) ?? <span className="italic">{msg("budget.accountsClient.budget_manuel")}</span>}
                </td>
                <td className="px-4 py-2 text-right">
                  <input
                    type="number" step="0.01" defaultValue={a.balance} readOnly={!!activeView()}
                    onBlur={(e) => handleQuickBalance(a, e.target.value)}
                    className="border border-transparent hover:border-gray-200 focus:border-gray-300 rounded px-2 py-1 w-28 text-right focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2 text-right whitespace-nowrap">
                  <button data-edit onClick={() => startEdit(a)} className="text-gray-400 hover:text-accent-strong text-xs mr-2">✎</button>
                  <button data-edit onClick={() => handleDelete(a.id)} className="text-gray-400 hover:text-negative text-xs">✕</button>
                </td>
              </tr>
            ))}
            {accounts.length === 0 && (
              <tr><td colSpan={4} className="px-4 py-6 text-center text-gray-400">{msg("budget.accountsClient.aucun_compte_enregistre")}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {balanceData.length > 0 && (
        <div className="card p-4">
          <p className="text-sm text-gray-500 mb-2">{msg("budget.accountsClient.repartition_du_solde_actuel")}</p>
          <LazyChart width="100%" height={240}>
            <PieChart>
              <Pie isAnimationActive={false} data={balanceData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90}>
                {balanceData.map((_, i) => <Cell key={i} fill={CATEGORICAL_PALETTE[i % CATEGORICAL_PALETTE.length]} />)}
              </Pie>
              <Tooltip content={<MoneyTooltip />} />
              <Legend />
            </PieChart>
          </LazyChart>
        </div>
      )}
    </div>
  );
}
