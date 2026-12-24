"use client";
import { useEffect, useState, Fragment } from "react";
import Amount from "@/components/ui/Amount";
import { useConfirm } from "@/components/ui/Dialog";
import { fieldBase } from "@/components/ui/Field";
import { getJson, sendJson } from "@/lib/api";
import { localToday } from "@/lib/dates";
import { formatDate, num } from "@/lib/format";
import { msg } from "@/lib/i18n/wealth";

type Valuation = { id: string; date: string; estimatedValue: number; note?: string };
type PrivateInvestment = {
  id: string;
  name: string;
  amountInvested: number;
  currency: string;
  startDate: string;
  expectedReturnPct: number | null;
  notes?: string;
  closedAt: string | null;
  closedAmount: number | null;
  valuations: Valuation[];
};

const emptyForm = { name: "", amountInvested: "", currency: "EUR", startDate: localToday(), expectedReturnPct: "", notes: "" };

export default function PrivateInvestments() {
  const confirmDialog = useConfirm();
  const [items, setItems] = useState<PrivateInvestment[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [revaluing, setRevaluing] = useState<string | null>(null);
  const [revalForm, setRevalForm] = useState({ estimatedValue: "", note: "" });
  const [closing, setClosing] = useState<string | null>(null);
  const [closeForm, setCloseForm] = useState({ date: localToday(), amount: "" });
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);

  function refetch() {
    return getJson("/api/private-investments").then((data) => { setItems(data); setLoading(false); });
  }

  useEffect(() => { refetch(); }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name || !form.amountInvested) return;
    await sendJson("/api/private-investments", "POST", {
        name: form.name,
        amountInvested: Number(form.amountInvested),
        currency: form.currency,
        startDate: new Date(form.startDate).toISOString(),
        expectedReturnPct: form.expectedReturnPct ? Number(form.expectedReturnPct) : null,
        notes: form.notes || undefined,
      });
    setForm(emptyForm);
    setShowForm(false);
    refetch();
  }

  async function handleDelete(id: string) {
    if (!(await confirmDialog({ title: msg("wealth.privateInvestments.supprimer_cet_investissement"), message: "Tout son historique de valorisation sera supprimé.", confirmLabel: "Supprimer", danger: true }))) return;
    await sendJson(`/api/private-investments/${id}`, "DELETE");
    refetch();
  }

  async function handleRevalue(id: string) {
    if (!revalForm.estimatedValue) return;
    await sendJson(`/api/private-investments/${id}/valuations`, "POST", { estimatedValue: Number(revalForm.estimatedValue), note: revalForm.note || undefined });
    setRevaluing(null);
    setRevalForm({ estimatedValue: "", note: "" });
    refetch();
  }

  async function handleClose(id: string) {
    if (!closeForm.amount) return;
    await fetch(`/api/private-investments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ closedAt: new Date(closeForm.date).toISOString(), closedAmount: Number(closeForm.amount) }),
    });
    setClosing(null);
    setCloseForm({ date: localToday(), amount: "" });
    refetch();
  }

  async function handleReopen(id: string) {
    await sendJson(`/api/private-investments/${id}`, "PATCH", { closedAt: null, closedAmount: null });
    refetch();
  }

  function latestValuation(inv: PrivateInvestment) {
    return [...inv.valuations].sort((a, b) => a.date.localeCompare(b.date)).pop();
  }

  // Valeur théorique attendue aujourd'hui selon le rendement annuel visé (intérêts composés)
  function expectedValueToday(inv: PrivateInvestment) {
    if (!inv.expectedReturnPct) return null;
    const years = (Date.now() - new Date(inv.startDate).getTime()) / (365.25 * 24 * 3600 * 1000);
    return inv.amountInvested * Math.pow(1 + inv.expectedReturnPct / 100, years);
  }

  if (loading) return null;

  const activeItems = items.filter((i) => !i.closedAt);
  const closedItems = items.filter((i) => i.closedAt);

  return (
    <section className="space-y-4">
      <div className="card p-4 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-ink">{msg("wealth.privateInvestments.investissements_non_cotes")}</h2>
          <p className="text-xs text-gray-400">{msg("wealth.privateInvestments.immobilier_prets_prives_parts")}</p>
        </div>
        <button onClick={() => setShowForm((s) => !s)} className="text-sm bg-ink text-surface hover:bg-gray-800 rounded-lg px-4 py-2 font-medium">
          {showForm ? "Annuler" : "+ Ajouter"}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="card p-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="text-xs text-gray-500 block mb-1">{msg("wealth.debtsClient.nom")}</label>
            <input placeholder={msg("wealth.privateInvestments.ex_local_commercial_pret")} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={`${fieldBase} px-3 py-1.5 w-56`} required />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">{msg("wealth.privateInvestments.capital_investi")}</label>
            <input type="number" step="0.01" value={form.amountInvested} onChange={(e) => setForm((f) => ({ ...f, amountInvested: e.target.value }))} className={`${fieldBase} px-3 py-1.5 w-32 text-right`} required />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">{msg("wealth.privateInvestments.devise")}</label>
            <select value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))} className={`${fieldBase} px-3 py-1.5`}>
              <option value="EUR">{msg("wealth.privateInvestments.eur")}</option>
              <option value="USD">{msg("wealth.privateInvestments.usd")}</option>
              <option value="GBP">{msg("wealth.privateInvestments.gbp")}</option>
              <option value="CHF">{msg("wealth.privateInvestments.chf")}</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">{msg("wealth.debtsClient.date_de_debut")}</label>
            <input type="date" value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} className={`${fieldBase} px-3 py-1.5`} />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">{msg("wealth.privateInvestments.rendement_annuel_attendu")}</label>
            <input type="number" step="0.1" placeholder={msg("wealth.privateInvestments.ex_5")} value={form.expectedReturnPct} onChange={(e) => setForm((f) => ({ ...f, expectedReturnPct: e.target.value }))} className={`${fieldBase} px-3 py-1.5 w-28 text-right`} />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">{msg("wealth.privateInvestments.note_optionnel")}</label>
            <input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} className={`${fieldBase} px-3 py-1.5 w-40`} />
          </div>
          <button type="submit" className="bg-ink text-surface hover:bg-gray-800 rounded-lg px-4 py-1.5 text-sm font-medium">{msg("wealth.privateInvestments.ajouter")}</button>
        </form>
      )}

      <div className="card overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-left text-gray-500">
              <th className="px-4 py-2">{msg("wealth.debtsClient.nom")}</th>
              <th className="px-4 py-2 text-right">{msg("wealth.privateInvestments.capital_investi")}</th>
              <th className="px-4 py-2 text-right">{msg("wealth.privateInvestments.rendement_vise")}</th>
              <th className="px-4 py-2 text-right">{msg("wealth.privateInvestments.valeur_theorique_aujourd_hui")}</th>
              <th className="px-4 py-2 text-right">{msg("wealth.privateInvestments.derniere_reevaluation")}</th>
              <th className="px-4 py-2 text-right">{msg("wealth.privateInvestments.value")}</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {activeItems.map((inv) => {
              const last = latestValuation(inv);
              const currentValue = last?.estimatedValue ?? inv.amountInvested;
              const gain = currentValue - inv.amountInvested;
              const gainPct = inv.amountInvested ? (gain / inv.amountInvested) * 100 : 0;
              const theoretical = expectedValueToday(inv);
              return (
                <Fragment key={inv.id}>
                  <tr className="border-b border-gray-50">
                    <td className="px-4 py-2 font-medium">
                      {inv.name}
                      {inv.notes && <div className="text-xs text-gray-400 font-normal">{inv.notes}</div>}
                    </td>
                    <td className="px-4 py-2 text-right">{num(inv.amountInvested, 2)} {inv.currency}</td>
                    <td className="px-4 py-2 text-right text-gray-500">{inv.expectedReturnPct != null ? `${inv.expectedReturnPct}%/an` : "—"}</td>
                    <td className="px-4 py-2 text-right text-gray-500">{theoretical != null ? `${num(theoretical, 0)} ${inv.currency}` : "—"}</td>
                    <td className="px-4 py-2 text-right">
                      <Amount value={currentValue} currency={inv.currency} />
                      {last && <div className="text-xs text-gray-400">{formatDate(last.date)}</div>}
                    </td>
                    <td className={`px-4 py-2 text-right ${gain >= 0 ? "text-positive" : "text-negative"}`}>
                      <Amount value={gain} currency={inv.currency} /> ({num(gainPct, 1)} %)
                    </td>
                    <td className="px-4 py-2 text-right relative">
                      <button onClick={() => setMenuOpenId(menuOpenId === inv.id ? null : inv.id)} className="text-gray-400 hover:text-gray-600 w-6" title={msg("wealth.privateInvestments.actions")}>
                        ⋯
                      </button>
                      {menuOpenId === inv.id && (
                        <div className="absolute right-4 top-8 z-10 card bg-surface shadow-elev-2 py-1 w-44 text-sm text-left">
                          <button
                            onClick={() => { setRevaluing(revaluing === inv.id ? null : inv.id); setRevalForm({ estimatedValue: String(currentValue), note: "" }); setMenuOpenId(null); }}
                            className="w-full text-left px-4 py-2 hover:bg-gray-50"
                          >
                            {msg("wealth.privateInvestments.reevaluer")}
                          </button>
                          <button
                            onClick={() => { setClosing(closing === inv.id ? null : inv.id); setCloseForm({ date: localToday(), amount: String(currentValue) }); setMenuOpenId(null); }}
                            className="w-full text-left px-4 py-2 hover:bg-gray-50"
                          >
                            {msg("wealth.privateInvestments.cloturer_j_ai_ete")}
                          </button>
                          <button onClick={() => { handleDelete(inv.id); setMenuOpenId(null); }} className="w-full text-left px-4 py-2 hover:bg-negative-soft text-negative">
                            {msg("wealth.debtsClient.supprimer")}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                  {revaluing === inv.id && (
                    <tr className="bg-cream">
                      <td colSpan={7} className="px-4 py-3">
                        <div className="flex flex-wrap items-end gap-3">
                          <div>
                            <label className="text-xs text-gray-500 block mb-1">{msg("wealth.privateInvestments.nouvelle_valeur_estimee")}</label>
                            <input type="number" step="0.01" value={revalForm.estimatedValue} onChange={(e) => setRevalForm((f) => ({ ...f, estimatedValue: e.target.value }))} className={`${fieldBase} px-3 py-1.5 w-32 text-right`} />
                          </div>
                          <div>
                            <label className="text-xs text-gray-500 block mb-1">{msg("wealth.privateInvestments.note_optionnel")}</label>
                            <input value={revalForm.note} onChange={(e) => setRevalForm((f) => ({ ...f, note: e.target.value }))} className={`${fieldBase} px-3 py-1.5 w-56`} />
                          </div>
                          <button onClick={() => handleRevalue(inv.id)} className="bg-ink text-surface hover:bg-gray-800 rounded-lg px-4 py-1.5 text-sm font-medium">
                            {msg("wealth.estateClient.enregistrer")}
                          </button>
                        </div>
                        {inv.valuations.length > 1 && (
                          <div className="mt-3 text-xs text-gray-500 space-y-1">
                            <p className="font-medium">Historique :</p>
                            {[...inv.valuations].sort((a, b) => b.date.localeCompare(a.date)).map((v) => (
                              <p key={v.id}>{formatDate(v.date)} — {num(v.estimatedValue, 2)} {inv.currency} {v.note ? `(${v.note})` : ""}</p>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                  {closing === inv.id && (
                    <tr className="bg-negative-soft">
                      <td colSpan={7} className="px-4 py-3">
                        <div className="flex flex-wrap items-end gap-3">
                          <span className="text-sm text-gray-700">Clôturer "{inv.name}" — combien as-tu reçu au total ?</span>
                          <div>
                            <label className="text-xs text-gray-500 block mb-1">{msg("wealth.debtsClient.date")}</label>
                            <input type="date" value={closeForm.date} onChange={(e) => setCloseForm((f) => ({ ...f, date: e.target.value }))} className={`${fieldBase} px-3 py-1.5`} />
                          </div>
                          <div>
                            <label className="text-xs text-gray-500 block mb-1">{msg("wealth.privateInvestments.montant_recu")}</label>
                            <input type="number" step="0.01" value={closeForm.amount} onChange={(e) => setCloseForm((f) => ({ ...f, amount: e.target.value }))} className={`${fieldBase} px-3 py-1.5 w-32 text-right`} />
                          </div>
                          <button onClick={() => handleClose(inv.id)} className="bg-negative text-white rounded-lg px-4 py-1.5 text-sm font-medium">
                            {msg("wealth.privateInvestments.confirmer_la_cloture")}
                          </button>
                          <button onClick={() => setClosing(null)} className="text-xs text-gray-400">{msg("wealth.debtsClient.annuler")}</button>
                        </div>
                        <p className="text-xs text-gray-400 mt-2">
                          {msg("wealth.privateInvestments.une_fois_cloture_cet")}
                        </p>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {activeItems.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-6 text-center text-gray-400">{msg("wealth.privateInvestments.aucun_investissement_non_cote")}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {closedItems.length > 0 && (
        <div>
          <button onClick={() => setShowClosed((s) => !s)} className="text-sm text-gray-500 hover:text-gray-800">
            {showClosed ? "▾" : "▸"} {closedItems.length} investissement{closedItems.length > 1 ? "s" : ""} clôturé{closedItems.length > 1 ? "s" : ""}
          </button>
          {showClosed && (
            <div className="card overflow-x-auto mt-2">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-left text-gray-500">
                    <th className="px-4 py-2">{msg("wealth.debtsClient.nom")}</th>
                    <th className="px-4 py-2 text-right">{msg("wealth.privateInvestments.capital_investi")}</th>
                    <th className="px-4 py-2 text-right">{msg("wealth.privateInvestments.recu_a_la_cloture")}</th>
                    <th className="px-4 py-2 text-right">{msg("wealth.privateInvestments.value_finale")}</th>
                    <th className="px-4 py-2">{msg("wealth.privateInvestments.cloture_le")}</th>
                    <th className="px-4 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {closedItems.map((inv) => {
                    const gain = (inv.closedAmount ?? 0) - inv.amountInvested;
                    const gainPct = inv.amountInvested ? (gain / inv.amountInvested) * 100 : 0;
                    return (
                      <tr key={inv.id} className="border-b border-gray-50 text-gray-500">
                        <td className="px-4 py-2">{inv.name}</td>
                        <td className="px-4 py-2 text-right">{num(inv.amountInvested, 2)} {inv.currency}</td>
                        <td className="px-4 py-2 text-right"><Amount value={inv.closedAmount ?? 0} currency={inv.currency} /></td>
                        <td className={`px-4 py-2 text-right ${gain >= 0 ? "text-positive" : "text-negative"}`}>
                          <Amount value={gain} currency={inv.currency} /> ({num(gainPct, 1)} %)
                        </td>
                        <td className="px-4 py-2">{inv.closedAt ? formatDate(inv.closedAt) : "—"}</td>
                        <td className="px-4 py-2 text-right">
                          <button onClick={() => handleReopen(inv.id)} className="text-accent-strong text-xs">{msg("wealth.privateInvestments.rouvrir")}</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
