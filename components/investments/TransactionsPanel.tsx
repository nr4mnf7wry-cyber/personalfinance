"use client";

import { cloneElement, useId, useState } from "react";
import clsx from "clsx";
import Button from "@/components/ui/Button";
import InfoTip from "@/components/ui/InfoTip";
import { useConfirm } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import { EmptyState } from "@/components/ui/States";
import { AcqBadge } from "@/components/investments/LotBadges";
import { ACQUISITION_TYPES, ACQ_LABEL, ACQ_HELP, EMPLOYER_ACQ, RECEIVED_ACQ, asAcq, type AcquisitionType } from "@/lib/lots";
import type { Instrument } from "@/lib/useInvestmentData";
import type { EmployerPlan } from "@/lib/usePreferences";

const CURRENCIES = ["EUR", "USD", "GBP", "CHF"];
const today = () => new Date().toISOString().slice(0, 10);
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
    if (!r.ok) { setError((await r.json().catch(() => null))?.error ?? "Enregistrement impossible."); return; }
    toast(editingId ? "Transaction mise à jour." : "Transaction ajoutée.");
    setOpen(false); setEditingId(null); setF(empty); onChanged();
  }
  async function remove(id: string) {
    if (!(await confirmDialog({ title: "Supprimer cette transaction ?", confirmLabel: "Supprimer", danger: true }))) return;
    await fetch(`/api/investments/${id}`, { method: "DELETE" }); toast("Transaction supprimée."); onChanged();
  }

  const input = "w-full text-sm border border-gray-300 rounded-lg px-2.5 py-1.5 bg-surface";
  const sorted = [...transactions].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const nameOf = (t: any) => instruments.find((i) => i.id === t.instrumentId)?.name ?? t.label ?? t.ticker;
  const askOrigin = isBuy && !isInsurance && !f.acquisitionType;
  const discount = employerLot && f.fmv !== "" && f.unitPrice !== "" ? (Number(f.fmv) - Number(f.unitPrice)) * (Number(f.quantity) || 0) : null;

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => { setOpen((o) => !o); setEditingId(null); setF(empty); setError(null); }} aria-expanded={open}>{open ? "Fermer" : "+ Ajouter une transaction"}</Button>
      </div>
      {open && (
        <form onSubmit={submit} className="card p-5 space-y-4" aria-label="Transaction">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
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
            <F t="Opération"><select className={input} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as any })}><option value="achat">{isInsurance ? "Versement" : "Entrée (achat, réception…)"}</option><option value="vente">{isInsurance ? "Retrait" : "Vente"}</option></select></F>
          </div>

          {isBuy && !isInsurance && (
            <fieldset>
              <legend className="text-h3 text-ink">Comment avez-vous obtenu ces actions ?</legend>
              <p className="text-caption text-muted mt-0.5">Les actions reçues de votre employeur font partie de votre patrimoine, mais ce n'est ni votre argent investi ni votre épargne.</p>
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
                <input type="date" className={input} value={f.date} max={isBuy && acq === "rsu_vest" ? undefined : today()} onChange={(e) => setF({ ...f, date: e.target.value })} />
              </F>
              {!isInsurance && <F t="Quantité"><input inputMode="decimal" className={`${input} text-right`} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></F>}
              <F t={isInsurance ? "Montant versé" : employerLot ? "Prix payé par vous (par action)" : "Prix unitaire"} tip={RECEIVED_ACQ.has(acq) && isBuy ? "0 si vous n'avez rien payé. Modifiable si une contribution a été retenue." : undefined}>
                <input inputMode="decimal" className={`${input} text-right`} value={f.unitPrice} onChange={(e) => setF({ ...f, unitPrice: e.target.value })} />
              </F>
              {!f.instrumentId && <F t="Devise"><select className={input} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></F>}

              {employerLot && <>
                <F t={`Valeur de marché à l'acquisition (par action)${future ? " — facultatif" : ""}`} tip="Cours de l'action le jour où elle vous est acquise (relevé du plan ou fiche de paie). Il sert à calculer l'apport de votre employeur et le rendement après réception.">
                  <input inputMode="decimal" className={`${input} text-right`} value={f.fmv} onChange={(e) => setF({ ...f, fmv: e.target.value })} />
                </F>
                <F t="Plan"><input className={input} value={f.planName} list="plans" onChange={(e) => setF({ ...f, planName: e.target.value })} /></F>
                <F t="Employeur"><input className={input} value={f.employer} onChange={(e) => setF({ ...f, employer: e.target.value })} /></F>
                {acq === "rsu_vest" && <F t="Date d'attribution (grant)"><input type="date" className={input} value={f.grantDate} onChange={(e) => setF({ ...f, grantDate: e.target.value })} /></F>}
                <F t="Fin de la période de blocage" tip="Période d'indisponibilité : les actions comptent dans votre patrimoine, mais vous ne pouvez pas les vendre avant cette date."><input type="date" className={input} value={f.lockUntil} onChange={(e) => setF({ ...f, lockUntil: e.target.value })} /></F>
              </>}

              <F t="Frais de courtage"><input inputMode="decimal" className={`${input} text-right`} value={f.fees} onChange={(e) => setF({ ...f, fees: e.target.value })} /></F>
              {(!employerLot || acq === "plan_purchase") && <F t="Taxe sur opérations de bourse (TOB)"><input inputMode="decimal" className={`${input} text-right`} value={f.tob} onChange={(e) => setF({ ...f, tob: e.target.value })} /></F>}
              <F t="Autres taxes"><input inputMode="decimal" className={`${input} text-right`} value={f.otherTaxes} onChange={(e) => setF({ ...f, otherTaxes: e.target.value })} /></F>
              {f.type === "vente" && <>
                <F t="Taxe Reynders retenue"><input inputMode="decimal" className={`${input} text-right`} value={f.reyndersTax} onChange={(e) => setF({ ...f, reyndersTax: e.target.value })} /></F>
                <F t="Taxe sur plus-value retenue"><input inputMode="decimal" className={`${input} text-right`} value={f.cgtWithheld} onChange={(e) => setF({ ...f, cgtWithheld: e.target.value })} /></F>
              </>}
            </div>
          )}
          <datalist id="plans">{plans.map((p) => <option key={p.id} value={p.name} />)}</datalist>

          {employerLot && !askOrigin && (
            <div className="space-y-3">
              {discount != null && Number.isFinite(discount) && (
                <p className="text-small text-employer bg-employer-soft rounded-md px-3 py-2">
                  Apport de votre employeur sur ce lot : <span className="money tabular-nums">{discount.toLocaleString("fr-BE", { maximumFractionDigits: 2 })} {inst?.currency ?? f.currency}</span> (valeur à l'acquisition − prix payé). Il ne compte ni dans votre capital investi, ni dans votre épargne.
                </p>
              )}
              <details className="text-sm">
                <summary className="cursor-pointer text-muted">Fiscalité de cet avantage (fiche de paie)</summary>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-2">
                  <F t="Avantage imposable reconnu" tip="Montant repris sur votre fiche de paie ou fiche fiscale (281.10). Laissez vide si vous ne le connaissez pas : une estimation sera proposée si les paramètres fiscaux de l'année existent."><input inputMode="decimal" className={`${input} text-right`} value={f.taxableBenefit} onChange={(e) => setF({ ...f, taxableBenefit: e.target.value })} /></F>
                  <F t="Année de revenus"><input inputMode="numeric" className={input} placeholder={f.date.slice(0, 4)} value={f.benefitTaxYear} onChange={(e) => setF({ ...f, benefitTaxYear: e.target.value })} /></F>
                  <F t="Retenu via la paie" tip="Précompte et cotisations déjà retenus sur cet avantage. Information seulement : aucun impôt supplémentaire n'est calculé."><input inputMode="decimal" className={`${input} text-right`} value={f.payrollTaxWithheld} onChange={(e) => setF({ ...f, payrollTaxWithheld: e.target.value })} /></F>
                  <label className="flex items-center gap-2 text-sm mt-5"><input type="checkbox" checked={f.forfeited} onChange={(e) => setF({ ...f, forfeited: e.target.checked })} /> Lot perdu (départ, conditions non remplies)</label>
                </div>
              </details>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={busy || askOrigin}>{busy ? "Enregistrement…" : editingId ? "Enregistrer" : "Ajouter"}</Button>
            {askOrigin ? <span className="text-xs text-muted">Choisissez d'abord l'origine des actions.</span> : <span className="text-xs text-muted">Frais et taxes dans la devise de la transaction, tels qu'indiqués sur l'avis d'exécution.</span>}
            {error && <span role="alert" className="text-sm text-negative">{error}</span>}
          </div>
        </form>
      )}

      {sorted.length === 0 ? <EmptyState title="Aucune transaction" /> : (
        <ul className="card divide-y divide-line">
          {sorted.map((t) => {
            const costs = (t.fees ?? 0) + (t.tob ?? 0) + (t.otherTaxes ?? 0);
            const a = asAcq(t.acquisitionType);
            const isFuture = String(t.date).slice(0, 10) > today();
            return (
              <li key={t.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="w-24 text-muted tabular-nums">{new Date(t.date).toLocaleDateString("fr-BE")}</span>
                <span className="flex-1 min-w-[160px] flex flex-wrap items-center gap-1.5">
                  {t.type === "vente" ? <span className="text-muted">Vente</span> : a === "purchase" ? <span>Achat</span> : <AcqBadge type={a} />}
                  {isFuture && <span className="text-caption text-info">non acquis</span>}
                  {t.lotStatus === "forfeited" && <span className="text-caption text-muted">perdu</span>}
                  <span className="font-medium">{nameOf(t)}</span>
                </span>
                <span className="tabular-nums text-muted">{t.quantity.toLocaleString("fr-BE", { maximumFractionDigits: 4 })} × {t.unitPrice.toLocaleString("fr-BE", { maximumFractionDigits: 4 })} {t.currency}</span>
                <span className="tabular-nums w-28 text-right font-medium money">{t.amount.toLocaleString("fr-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {t.currency}</span>
                <span className="tabular-nums w-28 text-right text-xs text-muted">{costs > 0 ? `frais ${costs.toLocaleString("fr-BE", { maximumFractionDigits: 2 })}${t.tob ? ` (TOB ${t.tob.toLocaleString("fr-BE")})` : ""}` : "sans frais saisis"}</span>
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
