"use client";
// Ajouter ou modifier un actif : type, prix et date d'achat, valeur aujourd'hui, évolution par an, part détenue, prêt lié.
import { useState } from "react";
import OwnerPicker, { useOwnerField } from "@/components/couple/OwnerPicker";
import Button from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import FormField from "@/components/ui/FormField";
import { useToast } from "@/components/ui/Toast";
import type { Asset, Loan } from "@/components/wealth/types";
import { errorOf, sendJson } from "@/lib/api";
import { localToday } from "@/lib/dates";
import { asKind, ASSET_KIND_LABEL, ASSET_KINDS, type AssetKind } from "@/lib/finance/assets";
import { parseAmount, parsePct } from "@/lib/fplan/parseCellInput";

const KIND_OF_LOAN: Record<string, AssetKind> = { house: "real_estate", real_estate_investment: "real_estate", car: "vehicle" };
const iso = (d: string) => new Date(d + "T12:00:00").toISOString();
const str = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));

export default function AssetForm({ asset, kind, loan, loans, onClose, onSaved }: {
  asset?: Asset; kind?: AssetKind; loan?: Loan; loans: Loan[]; onClose: () => void; onSaved: (id: string) => void;
}) {
  const toast = useToast();
  const linked = asset ? loans.find((l) => l.assetId === asset.id) : loan;
  const [f, setF] = useState({
    kind: asset ? asKind(asset.kind) : kind ?? (loan ? KIND_OF_LOAN[loan.type] ?? "other" : "real_estate"), name: asset?.name ?? loan?.name ?? "",
    price: str(asset?.amountInvested), date: (asset?.startDate ?? loan?.startDate ?? localToday()).slice(0, 10), today: "", evolution: str(asset?.evolutionPct),
    share: str(asset?.ownershipPct ?? 100), debtId: linked?.id ?? "", currency: asset?.currency ?? "EUR", notes: asset?.notes ?? "",
  });
  // Compte à deux : nouvel actif → à choisir ; actif d'un prêt existant → même propriétaire proposé
  const own = useOwnerField(asset ? asset.ownerId ?? null : loan ? loan.ownerId ?? null : undefined); const [owner, setOwner] = useState(own.initial);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const choices = loans.filter((l) => !l.assetId || l.assetId === asset?.id);

  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    const price = parseAmount(f.price), share = parsePct(f.share), evolution = parsePct(f.evolution), today = parseAmount(f.today);
    if (!f.name.trim()) return setErr("Nom à compléter");
    if (own.needed && owner === undefined) return setErr("À qui ?");
    if (price == null || price < 0) return setErr("Prix d'achat à compléter");
    if (share == null || share <= 0 || share > 100) return setErr("Part entre 1 et 100 %");
    if (f.evolution.trim() && evolution == null) return setErr("Évolution illisible");
    if (f.today.trim() && today == null) return setErr("Valeur illisible");
    setBusy(true);
    const body = { name: f.name.trim(), kind: f.kind, amountInvested: price, currency: f.currency, startDate: iso(f.date), evolutionPct: evolution, ownershipPct: share, notes: f.notes, ...own.body(owner) };
    const r = asset ? await sendJson(`/api/private-investments/${asset.id}`, "PATCH", body)
      : await sendJson("/api/private-investments", "POST", { ...body, estimate: today == null ? null : { date: iso(localToday()), value: today }, debtId: f.debtId || null });
    if (!r.ok) { setBusy(false); return setErr(await errorOf(r, "Enregistrement impossible")); }
    const id = asset?.id ?? (await r.json()).id as string;
    if (asset && (linked?.id ?? "") !== f.debtId) {
      const rs = [linked && await sendJson(`/api/debts/${linked.id}`, "PATCH", { assetId: null }), f.debtId && await sendJson(`/api/debts/${f.debtId}`, "PATCH", { assetId: id })].filter(Boolean) as Response[];
      const bad = rs.find((x) => !x.ok); if (bad) { setBusy(false); return setErr(await errorOf(bad, "Prêt non lié")); }
    }
    toast(asset ? "Actif mis à jour" : "Actif ajouté"); onSaved(id);
  }
  return (
    <Drawer open title={asset ? asset.name : ASSET_KIND_LABEL[f.kind]} onClose={onClose}
      footer={<>{err && <span role="alert" className="text-small text-negative mr-auto self-center">{err}</span>}<Button onClick={onClose}>Annuler</Button><Button variant="primary" type="submit" form="asset-form" disabled={busy}>{asset ? "Enregistrer" : "Ajouter"}</Button></>}>
      <form id="asset-form" onSubmit={save} className="grid grid-cols-2 gap-x-3 gap-y-4">
        <FormField label="Nom" wide><input value={f.name} onChange={set("name")} /></FormField>
        <OwnerPicker value={owner} onChange={setOwner} />
        <FormField label="Type"><select value={f.kind} onChange={set("kind")}>{ASSET_KINDS.map((k) => <option key={k} value={k}>{ASSET_KIND_LABEL[k]}</option>)}</select></FormField>
        <FormField label="Devise"><select value={f.currency} onChange={set("currency")}>{Array.from(new Set(["EUR", "USD", "GBP", "CHF", f.currency])).map((c) => <option key={c}>{c}</option>)}</select></FormField>
        <FormField label="Prix d'achat"><input inputMode="decimal" value={f.price} onChange={set("price")} className="text-right tabular-nums" /></FormField>
        <FormField label="Date d'achat"><input type="date" value={f.date} max={localToday()} onChange={set("date")} /></FormField>
        {!asset && <FormField label="Valeur aujourd'hui"><input inputMode="decimal" value={f.today} onChange={set("today")} className="text-right tabular-nums" /></FormField>}
        <FormField label="Évolution par an (%)"><input inputMode="text" value={f.evolution} onChange={set("evolution")} className="text-right tabular-nums" /></FormField>
        <FormField label={own.needed ? "Part détenue (%)" : "Ma part (%)"}><input inputMode="decimal" value={f.share} onChange={set("share")} className="text-right tabular-nums" /></FormField>
        {choices.length > 0 && <FormField label="Prêt lié"><select value={f.debtId} onChange={set("debtId")}><option value="">Aucun</option>{choices.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></FormField>}
        <FormField label="Note" wide><input value={f.notes} onChange={set("notes")} /></FormField>
      </form>
    </Drawer>
  );
}
