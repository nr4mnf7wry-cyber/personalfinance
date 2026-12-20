"use client";

import { useState } from "react";
import { Money } from "@/components/BlurToggle";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/States";
import type { Instrument } from "@/lib/useInvestmentData";

const CURRENCIES = ["EUR", "USD", "GBP", "CHF"];
const today = () => new Date().toISOString().slice(0, 10);
const empty = { instrumentId: "", ticker: "", label: "", date: today(), type: "achat" as "achat" | "vente", quantity: "", unitPrice: "", currency: "EUR", fees: "", tob: "", otherTaxes: "", reyndersTax: "", cgtWithheld: "" };

function F({ t, children, className = "" }: { t: string; children: React.ReactNode; className?: string }) {
  return <label className={`block ${className}`}><span className="text-xs text-muted">{t}</span><span className="block mt-1">{children}</span></label>;
}

export default function TransactionsPanel({ instruments, transactions, onChanged }: { instruments: Instrument[]; transactions: any[]; onChanged: () => void }) {
  const confirmDialog = useConfirm();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [f, setF] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inst = instruments.find((i) => i.id === f.instrumentId);
  const isInsurance = inst?.type === "pension_insurance";

  function edit(t: any) {
    setEditingId(t.id);
    setF({ instrumentId: t.instrumentId ?? "", ticker: t.ticker, label: t.label ?? "", date: String(t.date).slice(0, 10), type: t.type, quantity: String(t.quantity), unitPrice: String(t.unitPrice), currency: t.currency ?? "EUR", fees: t.fees ? String(t.fees) : "", tob: t.tob ? String(t.tob) : "", otherTaxes: t.otherTaxes ? String(t.otherTaxes) : "", reyndersTax: t.reyndersTax ? String(t.reyndersTax) : "", cgtWithheld: t.cgtWithheld ? String(t.cgtWithheld) : "" });
    setOpen(true);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    const qty = isInsurance ? 1 : Number(f.quantity);
    if (!(qty > 0) || !(Number(f.unitPrice) > 0)) { setError("Quantité et prix doivent être positifs."); return; }
    if (!f.instrumentId && !f.ticker.trim()) { setError("Choisissez un instrument ou saisissez un ticker."); return; }
    setBusy(true);
    const body = JSON.stringify({
      date: new Date(f.date + "T12:00:00").toISOString(),
      ticker: inst ? (inst.ticker ?? inst.isin ?? inst.name).slice(0, 30) : f.ticker.trim(),
      label: inst?.name ?? (f.label || undefined),
      instrumentId: f.instrumentId || undefined,
      type: f.type, quantity: qty, unitPrice: Number(f.unitPrice), currency: inst?.currency ?? f.currency,
      fees: Number(f.fees) || 0, tob: Number(f.tob) || 0, otherTaxes: Number(f.otherTaxes) || 0,
      reyndersTax: Number(f.reyndersTax) || 0, cgtWithheld: Number(f.cgtWithheld) || 0,
    });
    const r = editingId
      ? await fetch(`/api/investments/${editingId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body })
      : await fetch("/api/investments", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    setBusy(false);
    if (!r.ok) { setError((await r.json().catch(() => null))?.error ?? "Enregistrement impossible."); return; }
    setOpen(false); setEditingId(null); setF(empty); onChanged();
  }
  async function remove(id: string) {
    if (!(await confirmDialog({ title: "Supprimer cette transaction ?", confirmLabel: "Supprimer", danger: true }))) return;
    await fetch(`/api/investments/${id}`, { method: "DELETE" }); onChanged();
  }

  const input = "w-full text-sm border border-gray-300 rounded-lg px-2.5 py-1.5 bg-surface";
  const sorted = [...transactions].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const nameOf = (t: any) => instruments.find((i) => i.id === t.instrumentId)?.name ?? t.label ?? t.ticker;

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button variant="accent" onClick={() => { setOpen((o) => !o); setEditingId(null); setF(empty); }} aria-expanded={open}>{open ? "Fermer" : "+ Ajouter une transaction"}</Button>
      </div>
      {open && (
        <form onSubmit={submit} className="card p-5 grid grid-cols-2 md:grid-cols-4 gap-3" aria-label="Transaction">
          <F t="Instrument" className="col-span-2">
            <select className={input} value={f.instrumentId} onChange={(e) => setF({ ...f, instrumentId: e.target.value })}>
              <option value="">Nouveau titre (ticker)…</option>
              {instruments.map((i) => <option key={i.id} value={i.id}>{i.name}{i.ticker ? ` (${i.ticker})` : i.isin ? ` (${i.isin})` : ""}</option>)}
            </select>
          </F>
          {!f.instrumentId && <>
            <F t="Ticker"><input className={input} value={f.ticker} placeholder="CSSPX.MI" onChange={(e) => setF({ ...f, ticker: e.target.value })} /></F>
            <F t="Nom (optionnel)"><input className={input} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></F>
          </>}
          <F t="Date"><input type="date" className={input} value={f.date} max={today()} onChange={(e) => setF({ ...f, date: e.target.value })} /></F>
          <F t="Opération"><select className={input} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as any })}><option value="achat">{isInsurance ? "Versement" : "Achat"}</option><option value="vente">{isInsurance ? "Retrait" : "Vente"}</option></select></F>
          {!isInsurance && <F t="Quantité"><input type="number" step="0.0001" min="0" className={`${input} text-right`} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></F>}
          <F t={isInsurance ? "Montant versé" : "Prix unitaire"}><input type="number" step="0.0001" min="0" className={`${input} text-right`} value={f.unitPrice} onChange={(e) => setF({ ...f, unitPrice: e.target.value })} /></F>
          {!f.instrumentId && <F t="Devise"><select className={input} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></F>}
          <F t="Frais de courtage"><input type="number" step="0.01" min="0" className={`${input} text-right`} value={f.fees} onChange={(e) => setF({ ...f, fees: e.target.value })} /></F>
          <F t="Taxe sur opérations de bourse (TOB)"><input type="number" step="0.01" min="0" className={`${input} text-right`} value={f.tob} onChange={(e) => setF({ ...f, tob: e.target.value })} /></F>
          <F t="Autres taxes"><input type="number" step="0.01" min="0" className={`${input} text-right`} value={f.otherTaxes} onChange={(e) => setF({ ...f, otherTaxes: e.target.value })} /></F>
          {f.type === "vente" && <>
            <F t="Taxe Reynders retenue"><input type="number" step="0.01" min="0" className={`${input} text-right`} value={f.reyndersTax} onChange={(e) => setF({ ...f, reyndersTax: e.target.value })} /></F>
            <F t="Taxe sur plus-value retenue"><input type="number" step="0.01" min="0" className={`${input} text-right`} value={f.cgtWithheld} onChange={(e) => setF({ ...f, cgtWithheld: e.target.value })} /></F>
          </>}
          <div className="col-span-2 md:col-span-4 flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={busy}>{busy ? "Enregistrement…" : editingId ? "Enregistrer" : "Ajouter"}</Button>
            <span className="text-xs text-muted">Montants des frais et taxes dans la devise de la transaction, tels qu'indiqués sur l'avis d'exécution.</span>
            {error && <span role="alert" className="text-sm text-negative">{error}</span>}
          </div>
        </form>
      )}

      {sorted.length === 0 ? <EmptyState title="Aucune transaction" /> : (
        <ul className="card divide-y divide-line">
          {sorted.map((t) => {
            const costs = (t.fees ?? 0) + (t.tob ?? 0) + (t.otherTaxes ?? 0);
            return (
              <li key={t.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="w-24 text-muted tabular-nums">{new Date(t.date).toLocaleDateString("fr-FR")}</span>
                <span className="flex-1 min-w-[140px]"><span className={t.type === "vente" ? "text-muted" : "text-ink"}>{t.type === "vente" ? "Vente" : "Achat"}</span> · <span className="font-medium">{nameOf(t)}</span></span>
                <span className="tabular-nums text-muted">{t.quantity.toLocaleString("fr-FR", { maximumFractionDigits: 4 })} × {t.unitPrice.toLocaleString("fr-FR", { maximumFractionDigits: 4 })} {t.currency}</span>
                <span className="tabular-nums w-28 text-right font-medium">{t.amount.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {t.currency}</span>
                <span className="tabular-nums w-28 text-right text-xs text-muted">{costs > 0 ? `frais ${costs.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}${t.tob ? ` (TOB ${t.tob.toLocaleString("fr-FR")})` : ""}` : "sans frais saisis"}</span>
                <span className="flex gap-1 ml-auto">
                  <Button variant="ghost" onClick={() => edit(t)} aria-label="Modifier la transaction">Modifier</Button>
                  <Button variant="ghost" onClick={() => remove(t.id)} aria-label="Supprimer la transaction">Supprimer</Button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
