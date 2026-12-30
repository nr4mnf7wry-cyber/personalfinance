"use client";
// Ajouter ou modifier un prêt. À la création, sa mensualité devient une charge fixe (app/api/debts).
import { useState } from "react";
import OwnerPicker, { useOwnerField } from "@/components/couple/OwnerPicker";
import Button from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import FormField from "@/components/ui/FormField";
import { useToast } from "@/components/ui/Toast";
import type { Asset, Loan } from "@/components/wealth/types";
import { errorOf, sendJson } from "@/lib/api";
import { localToday } from "@/lib/dates";
import { DEBT_TYPE_LABELS } from "@/lib/finance/loan";
import { parseAmount, parsePct } from "@/lib/fplan/parseCellInput";

const str = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));
export default function LoanForm({ loan, assets, onClose, onSaved }: { loan?: Loan; assets: Asset[]; onClose: () => void; onSaved: (id: string) => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: loan?.name ?? "", type: loan?.type ?? "house", startDate: (loan?.startDate ?? localToday()).slice(0, 10), amount: str(loan?.amount), rate: str(loan?.interestRatePct),
    months: str(loan?.durationMonths), payment: str(loan?.monthlyPayment), assetId: loan?.assetId ?? "", notes: loan?.notes ?? "" });
  const own = useOwnerField(loan ? loan.ownerId ?? null : undefined); const [owner, setOwner] = useState(own.initial);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    const amount = parseAmount(f.amount), rate = parsePct(f.rate), months = parseAmount(f.months), payment = parseAmount(f.payment);
    if (!f.name.trim()) return setErr("Nom à compléter");
    if (own.needed && owner === undefined) return setErr("À qui ?");
    if (!amount || amount <= 0) return setErr("Montant à compléter");
    if (rate == null || rate < 0 || rate > 100) return setErr("Taux à compléter");
    if (!months || months <= 0 || !Number.isInteger(months)) return setErr("Durée à compléter");
    if (!payment || payment <= 0) return setErr("Mensualité à compléter");
    setBusy(true);
    const body = { ...own.body(owner), name: f.name.trim(), type: f.type, startDate: new Date(f.startDate).toISOString(), amount, interestRatePct: rate, durationMonths: months, monthlyPayment: payment, assetId: f.assetId || null, notes: f.notes };
    const r = await sendJson(loan ? `/api/debts/${loan.id}` : "/api/debts", loan ? "PATCH" : "POST", body);
    if (!r.ok) { setBusy(false); return setErr(await errorOf(r, "Enregistrement impossible")); }
    toast(loan ? "Prêt mis à jour" : "Prêt et charge fixe ajoutés"); onSaved(loan?.id ?? (await r.json()).id);
  }
  const num = "text-right tabular-nums"; const open = assets.filter((a) => !a.closedAt || a.id === loan?.assetId);
  return (
    <Drawer open title={loan ? loan.name : "Prêt"} onClose={onClose}
      footer={<>{err && <span role="alert" className="text-small text-negative mr-auto self-center">{err}</span>}<Button onClick={onClose}>Annuler</Button><Button variant="primary" type="submit" form="loan-form" disabled={busy}>{loan ? "Enregistrer" : "Ajouter"}</Button></>}>
      <form id="loan-form" onSubmit={save} className="grid grid-cols-2 gap-x-3 gap-y-4">
        <FormField label="Nom" wide><input value={f.name} onChange={set("name")} /></FormField>
        <OwnerPicker value={owner} onChange={setOwner} />
        <FormField label="Type"><select value={f.type} onChange={set("type")}>{Object.entries(DEBT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></FormField>
        <FormField label="Date de début"><input type="date" value={f.startDate} onChange={set("startDate")} /></FormField>
        <FormField label="Montant emprunté"><input inputMode="decimal" value={f.amount} onChange={set("amount")} className={num} /></FormField>
        <FormField label="Taux annuel (%)"><input inputMode="decimal" value={f.rate} onChange={set("rate")} className={num} /></FormField>
        <FormField label="Durée (mois)"><input inputMode="numeric" value={f.months} onChange={set("months")} className={num} /></FormField>
        <FormField label="Mensualité"><input inputMode="decimal" value={f.payment} onChange={set("payment")} className={num} /></FormField>
        {open.length > 0 && <FormField label="Actif financé"><select value={f.assetId} onChange={set("assetId")}><option value="">Aucun</option>{open.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></FormField>}
        <FormField label="Note" wide><input value={f.notes} onChange={set("notes")} /></FormField>
      </form>
    </Drawer>
  );
}
