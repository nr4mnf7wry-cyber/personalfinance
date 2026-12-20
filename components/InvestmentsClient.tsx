"use client";

import { useConfirm } from "@/components/ui/Dialog";
import { useRates } from "@/lib/useRates";
import { usePrices } from "@/lib/usePrices";
import { currenciesOf, rateOf } from "@/lib/rates";
import { holdings, investedCapital, marketValue } from "@/lib/metrics";
import { useEffect, useMemo, useState } from "react";
import { PageSkeleton } from "@/components/ui/States";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, Legend,
} from "recharts";
import { Money } from "@/components/BlurToggle";
import StatTile from "@/components/StatTile";

type Transaction = {
  id: string;
  date: string;
  ticker: string;
  label?: string;
  type: "achat" | "vente";
  quantity: number;
  unitPrice: number;
  currency: string;
  amount: number;
  sector?: string;
};

import { CATEGORICAL_PALETTE as COLORS, GOLD, axisEuro } from "@/lib/theme";
const CURRENCIES = ["EUR", "USD", "GBP", "CHF"];

const emptyForm = { date: new Date().toISOString().slice(0, 10), ticker: "", label: "", type: "achat" as "achat" | "vente", quantity: "", unitPrice: "", currency: "EUR", sector: "" };

export default function InvestmentsClient() {
  const confirmDialog = useConfirm();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [view, setView] = useState<"positions" | "historique">("positions");

  function refetchTransactions() {
    return fetch("/api/investments").then((r) => r.json()).then(setTransactions);
  }

  function startEdit(t: Transaction) {
    setEditingId(t.id);
    setForm({
      date: t.date.slice(0, 10),
      ticker: t.ticker,
      label: t.label ?? "",
      type: t.type ?? "achat",
      quantity: String(t.quantity),
      unitPrice: String(t.unitPrice),
      currency: t.currency ?? "EUR",
      sector: t.sector ?? "",
    });
    setShowForm(true);
  }

  function cancelForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
  }

  async function handleDelete(id: string) {
    if (!(await confirmDialog({ title: "Supprimer cette transaction ?", confirmLabel: "Supprimer", danger: true }))) return;
    await fetch(`/api/investments/${id}`, { method: "DELETE" });
    refetchTransactions();
  }

  async function handleSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    if (!form.ticker || !form.quantity || !form.unitPrice) return;
    setSubmitting(true);
    const body = JSON.stringify({
      date: new Date(form.date).toISOString(),
      ticker: form.ticker,
      label: form.label || undefined,
      type: form.type,
      quantity: Number(form.quantity),
      unitPrice: Number(form.unitPrice),
      currency: form.currency,
      sector: form.sector || undefined,
    });
    const res = editingId
      ? await fetch(`/api/investments/${editingId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body })
      : await fetch("/api/investments", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    setSubmitting(false);
    if (res.ok) {
      cancelForm();
      refetchTransactions();
    }
  }

  useEffect(() => {
    fetch("/api/investments")
      .then((r) => r.json())
      .then((data) => { setTransactions(data); setLoading(false); });
  }, []);

  // Positions agrégées par ticker : quantité nette (achats - ventes), prix moyen
  // d'achat, plus-value réalisée (sur les ventes) et latente (sur ce qui reste)
  const positions = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of transactions) {
      if (!map.has(t.ticker)) map.set(t.ticker, []);
      map.get(t.ticker)!.push(t);
    }
    return Array.from(map.entries()).map(([ticker, txs]) => {
      const buys = txs.filter((t) => t.type !== "vente");
      const sells = txs.filter((t) => t.type === "vente");
      const currency = txs[0]?.currency ?? "EUR";
      const sector = txs[0]?.sector;
      const label = txs[0]?.label;

      const totalBuyQty = buys.reduce((s, t) => s + t.quantity, 0);
      const totalBuyAmount = buys.reduce((s, t) => s + t.amount, 0);
      const avgPrice = totalBuyQty !== 0 ? totalBuyAmount / totalBuyQty : 0;

      const totalSellQty = sells.reduce((s, t) => s + t.quantity, 0);
      const totalSellAmount = sells.reduce((s, t) => s + t.amount, 0);

      const quantity = totalBuyQty - totalSellQty;
      const invested = avgPrice * quantity; // coût d'acquisition de ce qu'il reste
      const realizedGain = totalSellAmount - avgPrice * totalSellQty; // plus-value déjà réalisée

      return { ticker, quantity, invested, avgPrice, currency, sector, label, realizedGain };
    });
  }, [transactions]);

  // Taux de change : source partagée, jamais de 1 par défaut silencieux
  const { rates } = useRates(useMemo(() => currenciesOf(positions), [positions]));

  // Cours actuels : service partagé (mêmes cours que la valeur de marché du Patrimoine)
  const heldTickers = useMemo(() => positions.filter((p) => p.quantity > 0).map((p) => p.ticker).sort(), [positions]);
  const { prices: priceInfos } = usePrices(heldTickers);
  const prices: Record<string, { price: number; changePercent: number } | { error: string } | null> = useMemo(
    () => Object.fromEntries(Object.entries(priceInfos).map(([t, i]) => [t, i.price != null ? { price: i.price, changePercent: i.changePercent ?? 0 } : { error: i.error ?? "Cours indisponible" }])),
    [priceInfos]
  );

  function toEur(amount: number, currency: string) {
    return amount * rateOf(rates, currency);
  }

  // Mêmes définitions que la page Patrimoine (lib/metrics) : capital investi / valeur de marché
  const metricPositions = useMemo(() => holdings(transactions as any), [transactions]);
  const priceMap = useMemo(() => Object.fromEntries(Object.entries(priceInfos).map(([t, i]) => [t, i.price ?? null])), [priceInfos]);
  const invested = investedCapital(metricPositions, rates);
  const market = marketValue(metricPositions, priceMap, rates);
  const totalInvested = invested.total;
  const totalCurrentValue = market.total;
  const totalRealizedGain = positions.reduce((s, p) => s + toEur(p.realizedGain, p.currency), 0);
  const totalUnrealizedGain = totalCurrentValue - totalInvested;
  const totalGain = totalUnrealizedGain + totalRealizedGain;
  const totalGainPct = totalInvested ? (totalUnrealizedGain / totalInvested) * 100 : 0;

  // Évolution du portefeuille (approximation : flux net cumulé achats - ventes, en EUR)
  const evolution = useMemo(() => {
    const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    const map = new Map<string, number>();
    for (const t of sorted) {
      const signed = t.type === "vente" ? -t.amount : t.amount;
      running += toEur(signed, t.currency ?? "EUR");
      const key = t.date.slice(0, 7);
      map.set(key, running);
    }
    return Array.from(map.entries()).map(([label, value]) => ({ label, value }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, rates]);

  const sectorAllocation = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of positions.filter((p) => p.quantity > 0)) {
      const key = p.sector ?? "Non renseigné";
      map.set(key, (map.get(key) ?? 0) + toEur(p.invested, p.currency));
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, rates]);

  const heldPositions = positions.filter((p) => p.quantity > 0.0001);

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-10">
      {/* Barre d'outils */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-ink">Portefeuille coté</h2>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden text-sm">
            <button
              onClick={() => setView("positions")}
              className={`px-3 py-1.5 ${view === "positions" ? "bg-ink text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}
            >
              Positions
            </button>
            <button
              onClick={() => setView("historique")}
              className={`px-3 py-1.5 border-l border-gray-300 ${view === "historique" ? "bg-ink text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}
            >
              Historique
            </button>
          </div>
          <button
            onClick={() => (showForm ? cancelForm() : setShowForm(true))}
            className="text-sm bg-accent-strong text-white rounded-lg px-4 py-2 font-medium"
          >
            {showForm ? "Annuler" : "+ Ajouter une transaction"}
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmitForm} className="card p-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="text-xs text-gray-500 block mb-1">Type</label>
            <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as "achat" | "vente" }))} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
              <option value="achat">Achat</option>
              <option value="vente">Vente</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">Date</label>
            <input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm" required />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">Ticker</label>
            <input placeholder="MSFT" value={form.ticker} onChange={(e) => setForm((f) => ({ ...f, ticker: e.target.value }))} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-28" required />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">Nom (optionnel)</label>
            <input placeholder="Microsoft" value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-36" />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">Quantité</label>
            <input type="number" step="0.0001" value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-24 text-right" required />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">Prix unitaire {form.type === "vente" ? "(vente)" : "(achat)"}</label>
            <input type="number" step="0.01" value={form.unitPrice} onChange={(e) => setForm((f) => ({ ...f, unitPrice: e.target.value }))} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-28 text-right" required />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">Devise</label>
            <select value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">Secteur (optionnel)</label>
            <input placeholder="Tech" value={form.sector} onChange={(e) => setForm((f) => ({ ...f, sector: e.target.value }))} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-28" />
          </div>
          <button type="submit" disabled={submitting} className="bg-accent-strong text-white rounded-lg px-4 py-1.5 text-sm font-medium disabled:opacity-50">
            {submitting ? "Enregistrement..." : editingId ? "Enregistrer" : "Ajouter"}
          </button>
        </form>
      )}

      {view === "positions" && (
      <>
      {/* Chiffres clés (convertis en EUR) */}
      <div className="grid grid-cols-1 min-[400px]:grid-cols-2 md:grid-cols-5 gap-4">
        <StatTile label="Valeur de marché" value={totalCurrentValue} />
        <StatTile label="Capital investi" value={totalInvested} />
        <div className="card p-5">
          <p className="text-sm text-gray-500">Plus/moins-value latente</p>
          {market.complete ? (
            <p className={`text-xl sm:text-2xl font-semibold tabular-nums ${totalUnrealizedGain >= 0 ? "text-positive" : "text-negative"}`}>
              <Money value={totalUnrealizedGain} /> ({totalGainPct.toFixed(1)}%)
            </p>
          ) : (
            <p className="text-sm text-muted mt-1">Non calculable : cours ou taux manquants ({[...market.unpriced, ...market.excluded].join(", ")}).</p>
          )}
        </div>
        <div className="card p-5">
          <p className="text-sm text-gray-500">Plus/moins-value réalisée</p>
          <p className={`text-xl sm:text-xl sm:text-2xl font-semibold tabular-nums tabular-nums ${totalRealizedGain >= 0 ? "text-positive" : "text-negative"}`}>
            <Money value={totalRealizedGain} />
          </p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-gray-500">Positions détenues</p>
          <p className="text-xl sm:text-2xl font-semibold">{heldPositions.length}</p>
        </div>
      </div>

      {/* Positions */}
      <section>
        <h2 className="text-lg font-semibold mb-3">Positions actuelles</h2>
        <p className="text-xs text-gray-400 mb-2">
          Montants convertis en EUR au taux du jour (source : Frankfurter / Banque Centrale Européenne)
        </p>
        {/* Mobile : une carte par position */}
        <ul className="sm:hidden card divide-y divide-line">
          {heldPositions.map((p) => {
            const result = prices[p.ticker];
            const live = result && "price" in result ? result : null;
            const valueEur = live ? toEur(live.price * p.quantity, p.currency) : null;
            const gain = valueEur != null ? valueEur - toEur(p.invested, p.currency) : null;
            return (
              <li key={p.ticker} className="px-4 py-3 text-sm">
                <div className="flex justify-between font-medium"><span>{p.ticker}</span><span className="tabular-nums">{valueEur != null ? <Money value={valueEur} /> : <span className="text-gray-400">cours indisponible</span>}</span></div>
                <div className="flex justify-between text-xs text-muted mt-1 tabular-nums">
                  <span>{p.quantity} × {p.avgPrice.toFixed(2)} {p.currency}</span>
                  {gain != null && <span className={gain >= 0 ? "text-positive" : "text-negative"}>{gain >= 0 ? "+" : "−"}<Money value={Math.abs(gain)} /></span>}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="hidden sm:block card overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-gray-500">
                <th className="px-4 py-2">Ticker</th>
                <th className="px-4 py-2 text-right">Quantité</th>
                <th className="px-4 py-2 text-right">Prix moyen d'achat</th>
                <th className="px-4 py-2 text-right">Cours actuel</th>
                <th className="px-4 py-2 text-right">Valeur actuelle (EUR)</th>
                <th className="px-4 py-2 text-right">+/- value latente</th>
                <th className="px-4 py-2 text-right">+/- value réalisée</th>
              </tr>
            </thead>
            <tbody>
              {heldPositions.map((p) => {
                const result = prices[p.ticker];
                const live = result && "price" in result ? result : null;
                const priceError = result && "error" in result ? result.error : null;
                const currentValueOrig = live ? live.price * p.quantity : p.invested;
                const currentValueEur = toEur(currentValueOrig, p.currency);
                const investedEur = toEur(p.invested, p.currency);
                const gain = currentValueEur - investedEur;
                const gainPct = investedEur ? (gain / investedEur) * 100 : 0;
                return (
                  <tr key={p.ticker} className="border-b border-gray-50">
                    <td className="px-4 py-2 font-medium">
                      {p.ticker} {p.currency !== "EUR" && <span className="text-xs text-gray-400 font-normal">({p.currency})</span>}
                    </td>
                    <td className="px-4 py-2 text-right">{p.quantity}</td>
                    <td className="px-4 py-2 text-right">{p.avgPrice.toFixed(2)} {p.currency}</td>
                    <td className="px-4 py-2 text-right">
                      {live ? (
                        `${live.price.toFixed(2)} ${p.currency}`
                      ) : priceError ? (
                        <span className="text-warning cursor-help" title={priceError}>⚠ indisponible</span>
                      ) : (
                        <span className="text-gray-400">…</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{live ? <Money value={currentValueEur} /> : <span className="text-gray-400" title="Cours indisponible">—</span>}</td>
                    <td className={`px-4 py-2 text-right tabular-nums ${!live ? "text-gray-400" : gain >= 0 ? "text-positive" : "text-negative"}`}>
                      {live ? <><Money value={gain} /> ({gainPct.toFixed(1)}%)</> : "—"}
                    </td>
                    <td className={`px-4 py-2 text-right ${p.realizedGain >= 0 ? "text-positive" : "text-negative"}`}>
                      {p.realizedGain !== 0 ? <Money value={toEur(p.realizedGain, p.currency)} /> : <span className="text-gray-400">—</span>}
                    </td>
                  </tr>
                );
              })}
              {heldPositions.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-gray-400">
                  Aucune position en cours — ajoute une transaction ci-dessus.
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Graphiques */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="card p-4">
          <p className="text-sm text-gray-500 mb-2">Apports nets cumulés (achats − ventes, en EUR)</p>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={evolution}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} tickFormatter={axisEuro} width={56} />
              <Tooltip formatter={(v: number) => `${v.toFixed(0)} €`} />
              <Line type="monotone" dataKey="value" stroke={GOLD} strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500 mb-2">Répartition par secteur (EUR)</p>
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={sectorAllocation} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90}>
                {sectorAllocation.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip formatter={(v: number) => `${v.toFixed(0)} €`} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
      </>
      )}

      {/* Historique des transactions */}
      {view === "historique" && (
      <section>
        <h2 className="text-lg font-semibold mb-3">Historique des transactions</h2>
        <div className="card overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-gray-500">
                <th className="px-4 py-2">Date</th>
                <th className="px-4 py-2">Type</th>
                <th className="px-4 py-2">Ticker</th>
                <th className="px-4 py-2">Titre</th>
                <th className="px-4 py-2 text-right">Quantité</th>
                <th className="px-4 py-2 text-right">Prix unitaire</th>
                <th className="px-4 py-2 text-right">Montant</th>
                <th className="px-4 py-2 text-right">Devise</th>
                <th className="px-4 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((t) => (
                <tr key={t.id} className="border-b border-gray-50 relative">
                  <td className="px-4 py-2">{new Date(t.date).toLocaleDateString("fr-FR")}</td>
                  <td className="px-4 py-2">
                    <span className={`text-xs px-2 py-0.5 rounded ${t.type === "vente" ? "bg-negative-soft text-negative" : "bg-positive-soft text-positive"}`}>
                      {t.type === "vente" ? "Vente" : "Achat"}
                    </span>
                  </td>
                  <td className="px-4 py-2 font-medium">{t.ticker}</td>
                  <td className="px-4 py-2 text-gray-500">{t.label ?? "—"}</td>
                  <td className="px-4 py-2 text-right">{t.quantity}</td>
                  <td className="px-4 py-2 text-right">{t.unitPrice.toFixed(2)}</td>
                  <td className="px-4 py-2 text-right">{t.amount.toFixed(2)}</td>
                  <td className="px-4 py-2 text-right text-gray-500">{t.currency ?? "EUR"}</td>
                  <td className="px-4 py-2 text-right relative">
                    <button onClick={() => setMenuOpenId(menuOpenId === t.id ? null : t.id)} className="text-gray-400 hover:text-gray-600 w-6" title="Actions">
                      ⋯
                    </button>
                    {menuOpenId === t.id && (
                      <div className="absolute right-4 top-8 z-10 card bg-white shadow-lg py-1 w-40 text-sm text-left">
                        <button onClick={() => { startEdit(t); setMenuOpenId(null); }} className="w-full text-left px-4 py-2 hover:bg-gray-50">
                          Modifier
                        </button>
                        <button onClick={() => { handleDelete(t.id); setMenuOpenId(null); }} className="w-full text-left px-4 py-2 hover:bg-negative-soft text-negative">
                          Supprimer
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {transactions.length === 0 && (
                <tr><td colSpan={9} className="px-4 py-6 text-center text-gray-400">Aucune transaction pour le moment.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}
    </div>
  );
}
