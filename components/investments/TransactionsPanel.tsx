"use client";

import clsx from "clsx";
import { cloneElement, useId, useState } from "react";
import { Note } from "@/components/help/Help";
import { AcqBadge } from "@/components/investments/LotBadges";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import InfoTip from "@/components/ui/InfoTip";
import { EmptyState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { errorOf, sendJson } from "@/lib/api";
import { localToday } from "@/lib/dates";
import { ACQUISITION_TYPES, ACQ_LABEL, ACQ_HELP, EMPLOYER_ACQ, RECEIVED_ACQ, asAcq, type AcquisitionType } from "@/lib/finance/lots";
import { formatDate, formatNumber } from "@/lib/format";
import type { Instrument } from "@/lib/hooks/useInvestmentData";
import type { EmployerPlan } from "@/lib/hooks/usePreferences";
import { useProgressive, MoreRows } from "@/lib/hooks/useProgressive";
import { msg } from "@/lib/i18n/investments";

const CURRENCIES = ["EUR", "USD", "GBP", "CHF"];
const today = () => localToday(); // jour à Bruxelles (pas UTC)
const empty = {
  instrumentId: "", ticker: "", label: "", date: today(), type: "achat" as "achat" | "vente", quantity: "", unitPrice: "", currency: "EUR",
  fees: "", tob: "", otherTaxes: "", reyndersTax: "", cgtWithheld: "",
  acquisitionType: "" as AcquisitionType | "", fmv: "", grantDate: "", lockUntil: "", planName: "", employer: "",
  forfeited: false, taxableBenefit: "", benefitTaxYear: "", payrollTaxWithheld: "",
};
type Form = typeof empty;

// Champ libellé : l'infobulle reste HORS du <label> (sinon le libellé viserait le bouton d'aide, pas le champ)
function F({ t, children, className = "", tip }: { t: string; children: React.ReactElement; className?: string; tip?: string }) {
  const id = useId();
  return (
    <div className={`min-w-0 ${className}`}>
      <span className="text-xs text-muted inline-flex items-center"><label htmlFor={id}>{t}</label>{tip && <InfoTip text={tip} />}</span>
      <div className="mt-1">{cloneElement(children, { id })}</div>
    </div>
  );
}
const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

export default function TransactionsPanel({ instruments, transactions, onChanged, plans = [] }: { instruments: Instrument[]; transactions: any[]; onChanged: () => void; plans?: EmployerPlan[] }) {
  const confirmDialog = useConfirm();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [f, setF] = useState<Form>(empty);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inst = instruments.find((i) => i.id === f.instrumentId);
  const isInsurance = inst?.type === "pension_insurance";
  const acq = (f.acquisitionType || "purchase") as AcquisitionType;
  const isBuy = f.type === "achat";
  const employerLot = isBuy && EMPLOYER_ACQ.has(acq);
  const future = f.date > today();

  function edit(t: any) {
    setEditingId(t.id);
    const d = (x: any) => (x ? String(x).slice(0, 10) : "");
    setF({ instrumentId: t.instrumentId ?? "", ticker: t.ticker, label: t.label ?? "", date: d(t.date), type: t.type, quantity: String(t.quantity), unitPrice: String(t.unitPrice), currency: t.currency ?? "EUR",
      fees: t.fees ? String(t.fees) : "", tob: t.tob ? String(t.tob) : "", otherTaxes: t.otherTaxes ? String(t.otherTaxes) : "", reyndersTax: t.reyndersTax ? String(t.reyndersTax) : "", cgtWithheld: t.cgtWithheld ? String(t.cgtWithheld) : "",
      acquisitionType: asAcq(t.acquisitionType), fmv: t.fmvAtAcquisition != null ? String(t.fmvAtAcquisition) : "", grantDate: d(t.grantDate), lockUntil: d(t.lockUntil),
      planName: t.planName ?? "", employer: t.employer ?? "", forfeited: t.lotStatus === "forfeited",
      taxableBenefit: t.taxableBenefit != null ? String(t.taxableBenefit) : "", benefitTaxYear: t.benefitTaxYear != null ? String(t.benefitTaxYear) : "", payrollTaxWithheld: t.payrollTaxWithheld != null ? String(t.payrollTaxWithheld) : "" });
    setOpen(true);
  }

  // Étape 1 : « Comment avez-vous obtenu ces actions ? » — prix payé prérempli à 0 pour les actions reçues (modifiable)
  function chooseAcq(a: AcquisitionType) {
    const plan = plans[0];
    setF((x) => ({ ...x, acquisitionType: a,
      unitPrice: RECEIVED_ACQ.has(a) && (x.unitPrice === "" || x.unitPrice === "0") ? "0" : x.unitPrice === "0" ? "" : x.unitPrice,
      planName: EMPLOYER_ACQ.has(a) && !x.planName && plan ? plan.name : x.planName,
      employer: EMPLOYER_ACQ.has(a) && !x.employer && plan ? plan.employer : x.employer }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    const qty = isInsurance ? 1 : Number(f.quantity);
    const price = Number(f.unitPrice.replace(",", "."));
    const priceMustBePositive = !isBuy || !RECEIVED_ACQ.has(acq);
    if (!(qty > 0)) { setError("La quantité doit être positive."); return; }
    if (f.unitPrice === "" || !(price >= 0) || (priceMustBePositive && !(price > 0))) { setError(priceMustBePositive ? "Le prix doit être positif." : "Indiquez le prix payé (0 si vous n'avez rien payé)."); return; }
    if (!f.instrumentId && !f.ticker.trim()) { setError("Choisissez un instrument ou saisissez un ticker."); return; }
    if (employerLot && !future && !f.forfeited && f.fmv.trim() === "") { setError("Indiquez la valeur de marché unitaire à la date d'acquisition : elle détermine l'apport de votre employeur."); return; }
    if (future && !(isBuy && acq === "rsu_vest")) { setError("Seule une RSU/PSU pas encore acquise peut avoir une date future."); return; }
    setBusy(true);
    const lot = isBuy ? {
      acquisitionType: acq,
      fmvAtAcquisition: employerLot ? numOrNull(f.fmv) : null,
      grantDate: employerLot && f.grantDate ? f.grantDate : null,
      lockUntil: employerLot && f.lockUntil ? f.lockUntil : null,
      planName: employerLot ? f.planName.trim() || null : null,
      employer: employerLot ? f.employer.trim() || null : null,
      lotStatus: employerLot && f.forfeited ? "forfeited" : null,
      taxableBenefit: employerLot ? numOrNull(f.taxableBenefit) : null,
      benefitTaxYear: employerLot && f.benefitTaxYear ? Number(f.benefitTaxYear) : null,
      payrollTaxWithheld: employerLot ? numOrNull(f.payrollTaxWithheld) : null,
    } : {};
    const body = JSON.stringify({
      date: new Date(f.date + "T12:00:00").toISOString(),
      ticker: inst ? (inst.ticker ?? inst.isin ?? inst.name).slice(0, 30) : f.ticker.trim(),
      label: inst?.name ?? (f.label || undefined),
      instrumentId: f.instrumentId || undefined,
      type: f.type, quantity: qty, unitPrice: price, currency: inst?.currency ?? f.currency,
      fees: Number(f.fees) || 0, tob: Number(f.tob) || 0, otherTaxes: Number(f.otherTaxes) || 0,
      reyndersTax: Number(f.reyndersTax) || 0, cgtWithheld: Number(f.cgtWithheld) || 0,
      ...lot,
    });
    const r = editingId
      ? await fetch(`/api/investments/${editingId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body })
      : await fetch("/api/investments", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    setBusy(false);
    if (!r.ok) { setError(await errorOf(r, "Enregistrement impossible.")); return; }
    toast(editingId ? "Transaction mise à jour." : "Transaction ajoutée.");
    setOpen(false); setEditingId(null); setF(empty); onChanged();
  }
  async function remove(id: string) {
    if (!(await confirmDialog({ title: msg("investments.transactionsPanel.supprimer_cette_transaction"), confirmLabel: "Supprimer", danger: true }))) return;
    await sendJson(`/api/investments/${id}`, "DELETE"); toast("Transaction supprimée."); onChanged();
  }

  const sorted = [...transactions].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const prog = useProgressive(sorted, 60);
  const nameOf = (t: any) => instruments.find((i) => i.id === t.instrumentId)?.name ?? t.label ?? t.ticker;
  const askOrigin = isBuy && !isInsurance && !f.acquisitionType;
  const discount = employerLot && f.fmv !== "" && f.unitPrice !== "" ? (Number(f.fmv) - Number(f.unitPrice)) * (Number(f.quantity) || 0) : null;

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => { setOpen((o) => !o); setEditingId(null); setF(empty); setError(null); }} aria-expanded={open}>{open ? "Fermer" : "+ Ajouter une transaction"}</Button>
      </div>
      {open && (
        <form onSubmit={submit} className="card p-5 space-y-4" aria-label={msg("investments.transactionsPanel.transaction")}>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <F t="Instrument" className="col-span-2">
              <select className={inputClass} value={f.instrumentId} onChange={(e) => setF({ ...f, instrumentId: e.target.value })}>
                <option value="">{msg("investments.transactionsPanel.nouveau_titre_ticker")}</option>
                {instruments.map((i) => <option key={i.id} value={i.id}>{i.name}{i.ticker ? ` (${i.ticker})` : i.isin ? ` (${i.isin})` : ""}</option>)}
              </select>
            </F>
            {!f.instrumentId && <>
              <F t="Ticker"><input className={inputClass} value={f.ticker} placeholder={msg("investments.transactionsPanel.csspx_mi")} onChange={(e) => setF({ ...f, ticker: e.target.value })} /></F>
              <F t="Nom (optionnel)"><input className={inputClass} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></F>
            </>}
            <F t="Opération"><select className={inputClass} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as any })}><option value="achat">{isInsurance ? "Versement" : "Entrée (achat, réception…)"}</option><option value="vente">{isInsurance ? "Retrait" : "Vente"}</option></select></F>
          </div>

          {isBuy && !isInsurance && (
            <fieldset>
              <legend className="text-h3 text-ink">Comment avez-vous obtenu ces actions ?</legend>
              <Note>{msg("investments.transactionsPanel.les_actions_recues_de")}</Note>
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2" role="radiogroup">
                {ACQUISITION_TYPES.map((a) => (
                  <label key={a} className={clsx("flex gap-2 rounded-lg border p-3 cursor-pointer text-sm", f.acquisitionType === a ? "border-ink bg-gray-50" : "border-line hover:bg-gray-50")}>
                    <input type="radio" name="acq" className="mt-0.5" checked={f.acquisitionType === a} onChange={() => chooseAcq(a)} />
                    <span><span className="font-medium text-ink">{ACQ_LABEL[a]}</span><span className="block text-caption text-muted">{ACQ_HELP[a]}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {!askOrigin && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <F t={acq === "rsu_vest" && isBuy ? "Date d'acquisition (vesting)" : "Date"} tip={acq === "rsu_vest" && isBuy ? "Date à laquelle les actions vous appartiennent définitivement. Une date future = lot pas encore acquis, exclu de votre patrimoine." : undefined}>
                <input type="date" className={inputClass} value={f.date} max={isBuy && acq === "rsu_vest" ? undefined : today()} onChange={(e) => setF({ ...f, date: e.target.value })} />
              </F>
              {!isInsurance && <F t="Quantité"><input inputMode="decimal" className={`${inputClass} text-right`} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></F>}
              <F t={isInsurance ? "Montant versé" : employerLot ? "Prix payé par vous (par action)" : "Prix unitaire"} tip={RECEIVED_ACQ.has(acq) && isBuy ? "0 si vous n'avez rien payé. Modifiable si une contribution a été retenue." : undefined}>
                <input inputMode="decimal" className={`${inputClass} text-right`} value={f.unitPrice} onChange={(e) => setF({ ...f, unitPrice: e.target.value })} />
              </F>
              {!f.instrumentId && <F t="Devise"><select className={inputClass} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></F>}

              {employerLot && <>
                <F t={`Valeur de marché à l'acquisition (par action)${future ? " — facultatif" : ""}`} tip={msg("investments.transactionsPanel.cours_de_l_action")}>
                  <input inputMode="decimal" className={`${inputClass} text-right`} value={f.fmv} onChange={(e) => setF({ ...f, fmv: e.target.value })} />
                </F>
                <F t="Plan"><input className={inputClass} value={f.planName} list="plans" onChange={(e) => setF({ ...f, planName: e.target.value })} /></F>
                <F t="Employeur"><input className={inputClass} value={f.employer} onChange={(e) => setF({ ...f, employer: e.target.value })} /></F>
                {acq === "rsu_vest" && <F t="Date d'attribution (grant)"><input type="date" className={inputClass} value={f.grantDate} onChange={(e) => setF({ ...f, grantDate: e.target.value })} /></F>}
                <F t="Fin de la période de blocage" tip={msg("investments.transactionsPanel.periode_d_indisponibilite_les")}><input type="date" className={inputClass} value={f.lockUntil} onChange={(e) => setF({ ...f, lockUntil: e.target.value })} /></F>
              </>}

              <F t="Frais de courtage"><input inputMode="decimal" className={`${inputClass} text-right`} value={f.fees} onChange={(e) => setF({ ...f, fees: e.target.value })} /></F>
              {(!employerLot || acq === "plan_purchase") && <F t="Taxe sur opérations de bourse (TOB)"><input inputMode="decimal" className={`${inputClass} text-right`} value={f.tob} onChange={(e) => setF({ ...f, tob: e.target.value })} /></F>}
              <F t="Autres taxes"><input inputMode="decimal" className={`${inputClass} text-right`} value={f.otherTaxes} onChange={(e) => setF({ ...f, otherTaxes: e.target.value })} /></F>
              {f.type === "vente" && <>
                <F t="Taxe Reynders retenue"><input inputMode="decimal" className={`${inputClass} text-right`} value={f.reyndersTax} onChange={(e) => setF({ ...f, reyndersTax: e.target.value })} /></F>
                <F t="Taxe sur plus-value retenue"><input inputMode="decimal" className={`${inputClass} text-right`} value={f.cgtWithheld} onChange={(e) => setF({ ...f, cgtWithheld: e.target.value })} /></F>
              </>}
            </div>
          )}
          <datalist id="plans">{plans.map((p) => <option key={p.id} value={p.name} />)}</datalist>

          {employerLot && !askOrigin && (
            <div className="space-y-3">
              {discount != null && Number.isFinite(discount) && (
                <p className="text-small text-employer bg-employer-soft rounded-md px-3 py-2">
                  Apport de votre employeur sur ce lot : <span className="money tabular-nums">{formatNumber(discount, 2)} {inst?.currency ?? f.currency}</span>{msg("investments.transactionsPanel.valeur_a_l_acquisition")}
                </p>
              )}
              <details className="text-sm">
                <summary className="cursor-pointer text-muted">{msg("investments.transactionsPanel.fiscalite_de_cet_avantage")}</summary>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-2">
                  <F t="Avantage imposable reconnu (€)" tip={msg("investments.transactionsPanel.montant_repris_sur_votre")}><input inputMode="decimal" className={`${inputClass} text-right`} value={f.taxableBenefit} onChange={(e) => setF({ ...f, taxableBenefit: e.target.value })} /></F>
                  <F t="Année de revenus"><input inputMode="numeric" className={inputClass} placeholder={f.date.slice(0, 4)} value={f.benefitTaxYear} onChange={(e) => setF({ ...f, benefitTaxYear: e.target.value })} /></F>
                  <F t="Retenu via la paie (€)" tip={msg("investments.transactionsPanel.precompte_et_cotisations_deja")}><input inputMode="decimal" className={`${inputClass} text-right`} value={f.payrollTaxWithheld} onChange={(e) => setF({ ...f, payrollTaxWithheld: e.target.value })} /></F>
                  <label className="flex items-center gap-2 text-sm mt-5"><input type="checkbox" checked={f.forfeited} onChange={(e) => setF({ ...f, forfeited: e.target.checked })} />{msg("investments.transactionsPanel.lot_perdu_depart_conditions")}</label>
                </div>
              </details>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={busy || askOrigin}>{busy ? "Enregistrement…" : editingId ? "Enregistrer" : "Ajouter"}</Button>
            {askOrigin ? <span className="text-xs text-muted">{msg("investments.transactionsPanel.choisissez_d_abord_l")}</span> : <span className="text-xs text-muted">{msg("investments.transactionsPanel.frais_et_taxes_dans")}</span>}
            {error && <span role="alert" className="text-sm text-negative">{error}</span>}
          </div>
        </form>
      )}

      {sorted.length === 0 ? <EmptyState title={msg("investments.transactionsPanel.aucune_transaction")} /> : (
        <ul className="card divide-y divide-line">
          {prog.visible.map((t) => {
            const costs = (t.fees ?? 0) + (t.tob ?? 0) + (t.otherTaxes ?? 0);
            const a = asAcq(t.acquisitionType);
            const isFuture = String(t.date).slice(0, 10) > today();
            return (
              <li key={t.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="w-24 text-muted tabular-nums">{formatDate(t.date)}</span>
                <span className="flex-1 min-w-[160px] flex flex-wrap items-center gap-1.5">
                  {t.type === "vente" ? <span className="text-muted">{msg("investments.transactionsPanel.vente")}</span> : a === "purchase" ? <span>{msg("investments.transactionsPanel.achat")}</span> : <AcqBadge type={a} />}
                  {isFuture && <span className="text-caption text-info">{msg("investments.transactionsPanel.non_acquis")}</span>}
                  {t.lotStatus === "forfeited" && <span className="text-caption text-muted">{msg("investments.employerEquityPanel.perdu")}</span>}
                  <span className="font-medium">{nameOf(t)}</span>
                </span>
                <span className="tabular-nums text-muted">{formatNumber(t.quantity, 4)} × {formatNumber(t.unitPrice, 4)} {t.currency}</span>
                <span className="tabular-nums w-28 text-right font-medium money">{formatNumber(t.amount, 2, 2)} {t.currency}</span>
                <span className="tabular-nums w-28 text-right text-xs text-muted">{costs > 0 ? `frais ${formatNumber(costs, 2)}${t.tob ? ` (TOB ${formatNumber(t.tob)})` : ""}` : "sans frais saisis"}</span>
                <span className="flex gap-1 ml-auto">
                  <Button variant="ghost" onClick={() => edit(t)} aria-label={msg("investments.transactionsPanel.modifier_la_transaction")}>{msg("investments.debtsClient.modifier")}</Button>
                  <Button variant="ghost" onClick={() => remove(t.id)} aria-label={msg("investments.transactionsPanel.supprimer_la_transaction")}>{msg("investments.debtsClient.supprimer")}</Button>
                </span>
              </li>
            );
          })}
          <MoreRows p={prog} as="li" />
        </ul>
      )}
    </div>
  );
}
