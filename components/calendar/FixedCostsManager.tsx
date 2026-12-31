"use client";
// Paramètres › Charges fixes : propositions issues de la détection des récurrences (à confirmer une fois),
// puis gestion (montant, jour, fréquence, fin, dette liée, paiement automatique, provision).
import { useEffect, useMemo, useState } from "react";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { fieldBase } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { EmptyState, PageSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { errorOf, getJson, sendJson } from "@/lib/api";
import { proposals, type FixedCost } from "@/lib/calendar/fixedCosts";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { byName } from "@/lib/planner/model";

const FREQ: Record<string, string> = { monthly: "Mensuelle", quarterly: "Trimestrielle", yearly: "Annuelle" };
const PER: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 };
const field = `${fieldBase} w-full px-3 py-2 mt-1`;
const now = new Date(); const Y = now.getFullYear(), M = now.getMonth() + 1;

export default function FixedCostsManager() {
  const s = useWealthSnapshot(); const toast = useToast();
  const [list, setList] = useState<FixedCost[] | null>(null); const [edit, setEdit] = useState<FixedCost | null>(null);
  const [days, setDays] = useState<Record<string, number | "">>({});
  const load = () => getJson<FixedCost[]>("/api/fixed-costs", []).then(setList);
  useEffect(() => { load(); }, []);
  const props = useMemo(() => (list && !s.loading ? proposals(s.entriesAll as any[], list, Y, M) : []), [list, s.loading, s.entriesAll]);
  if (!list || s.loading) return <PageSkeleton rows={4} />;
  const add = () => setEdit({ id: "", name: "", category: "", amount: 0, dayOfMonth: 1, frequency: "monthly", startYear: Y, startMonth: M, endDate: null, autoPaid: false, provision: false, confirmed: true });
  async function confirmProposal(p: (typeof props)[number]) {
    const day = days[p.name]; if (!day) { toast("Indiquez le jour du prélèvement", "error"); return; }
    const r = await sendJson("/api/fixed-costs", "POST", { name: p.name, category: p.name, amount: Math.round(p.typical * 100) / 100, dayOfMonth: day, frequency: "monthly", startYear: Y, startMonth: M, confirmed: true }).catch(() => null);
    if (!r?.ok) { toast(await errorOf(r, "Enregistrement impossible"), "error"); return; }
    toast(`${p.name} ajoutée au calendrier`, "success"); load();
  }
  return (
    <div className="space-y-8">
      <PageHeader title="Charges fixes" menu={[{ label: "Ajouter une charge fixe", onClick: () => add() }]} />
      {props.length > 0 && (
        <section aria-label="Propositions" className="space-y-2">
          <h2 className="text-h3">À confirmer</h2>
          <ul className="card divide-y divide-line">
            {props.map((p) => (
              <li key={p.name} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                <span className="min-w-0"><span className="font-medium">{p.name}</span> <span className="text-muted">· <Amount value={p.typical} /> · vue {p.monthsSeen} mois</span></span>
                <span className="flex items-center gap-2">
                  <label className="text-small text-muted">Jour<input type="number" min={1} max={31} value={days[p.name] ?? ""} onChange={(e) => setDays((d) => ({ ...d, [p.name]: e.target.value === "" ? "" : Number(e.target.value) }))} className={`${fieldBase} ml-1 w-16 px-2 py-1`} /></label>
                  <Button variant="primary" size="sm" onClick={() => confirmProposal(p)}>Confirmer</Button>
                </span>
              </li>))}
          </ul>
        </section>
      )}
      {list.length === 0 && props.length === 0 ? <EmptyState title="Aucune charge fixe" action={<Button variant="primary" onClick={() => add()}>Ajouter</Button>} /> : list.length > 0 && (
        <ul className="card divide-y divide-line">
          {byName(list.map((f) => ({ ...f, key: f.id }))).flatMap((g) => [...(g.items.length > 1 ? [g] : []), ...g.items]).map((f) => ("items" in f ? (
            <li key={f.key} className="px-4 py-3 flex items-center justify-between gap-3 text-sm bg-gray-50/60"><span className="font-medium">{f.name} <span className="text-muted font-normal">× {f.items.length} · par mois</span></span><span className="font-medium"><Amount value={f.items.reduce((a, x) => a + x.amount / (PER[x.frequency] ?? 1), 0)} /></span></li>
          ) : (
            <li key={f.id}><button type="button" onClick={() => setEdit(f)} className="w-full px-4 py-3 flex items-center justify-between gap-3 text-sm text-left hover:bg-gray-50">
              <span className="min-w-0"><span className="font-medium">{f.name}</span> <span className="text-muted">· le {f.dayOfMonth} · {FREQ[f.frequency] ?? f.frequency}{f.endDate ? ` · jusqu'au ${f.endDate.split("-").reverse().join("/")}` : ""}{f.autoPaid ? " · payée automatiquement" : ""}</span></span>
              <Amount value={f.amount} /></button></li>)))}
        </ul>
      )}
      {edit && <Editor f={edit} debts={s.debts as any[]} cats={(s.categories as any[]).filter((c) => c.group === "fixes").map((c) => c.name)} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}

function Editor({ f, debts, cats, onClose, onSaved }: { f: FixedCost; debts: { id: string; name: string }[]; cats: string[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast(); const isNew = !f.id;
  const [v, setV] = useState({ ...f }); const [scope, setScope] = useState<"future" | "month">("future");
  const set = (p: Partial<FixedCost>) => setV((o) => ({ ...o, ...p }));
  async function save() {
    const body = { name: v.name, category: v.category || v.name, amount: v.amount, dayOfMonth: v.dayOfMonth, frequency: v.frequency, endDate: v.endDate || null, debtId: v.debtId || null, autoPaid: v.autoPaid, provision: v.provision };
    const r = isNew ? await sendJson("/api/fixed-costs", "POST", { ...body, startYear: v.startYear, startMonth: v.startMonth })
      : await sendJson(`/api/fixed-costs/${f.id}`, "PATCH", { ...body, scope, year: Y, month: M });
    if (!r.ok) { toast(await errorOf(r, "Enregistrement impossible"), "error"); return; }
    toast("Enregistré", "success"); onSaved();
  }
  async function remove() { const r = await sendJson(`/api/fixed-costs/${f.id}`, "DELETE"); if (r.ok) onSaved(); }
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={isNew ? "Nouvelle charge fixe" : f.name}>
      <button type="button" aria-label="Fermer" onClick={onClose} className="absolute inset-0 bg-ink/30 sheet-backdrop" />
      <div className="sheet relative w-full sm:max-w-lg bg-surface rounded-t-2xl sm:rounded-2xl shadow-[var(--elev-2)] p-5 space-y-3 max-h-[92vh] overflow-y-auto">
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-small"><span className="text-muted">Nom</span><input className={field} value={v.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="text-small"><span className="text-muted">Catégorie</span><input className={field} list="fixed-cats" value={v.category} onChange={(e) => set({ category: e.target.value })} /><datalist id="fixed-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></label>
          <CurrencyInput label="Montant" value={v.amount || null} onChange={(x) => set({ amount: x ?? 0 })} />
          <label className="text-small"><span className="text-muted">Jour du mois</span><input type="number" min={1} max={31} className={field} value={v.dayOfMonth} onChange={(e) => set({ dayOfMonth: Number(e.target.value) })} /></label>
          <label className="text-small"><span className="text-muted">Fréquence</span><select className={field} value={v.frequency} onChange={(e) => set({ frequency: e.target.value })}>{Object.entries(FREQ).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="text-small"><span className="text-muted">Fin (facultatif)</span><input type="date" className={field} value={v.endDate ?? ""} onChange={(e) => set({ endDate: e.target.value || null })} /></label>
          {debts.length > 0 && <label className="text-small sm:col-span-2"><span className="text-muted">Dette liée (facultatif)</span><select className={field} value={v.debtId ?? ""} onChange={(e) => set({ debtId: e.target.value || null })}><option value="">—</option>{debts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
        </div>
        <label className="flex items-center gap-2 text-small"><input type="checkbox" checked={v.autoPaid} onChange={(e) => set({ autoPaid: e.target.checked })} />Payée automatiquement</label>
        {v.frequency !== "monthly" && <label className="flex items-center gap-2 text-small"><input type="checkbox" checked={v.provision} onChange={(e) => set({ provision: e.target.checked })} />Afficher une provision mensuelle</label>}
        {!isNew && (
          <fieldset className="flex flex-wrap gap-4 text-small"><legend className="sr-only">Portée</legend>
            <label><input type="radio" checked={scope === "future"} onChange={() => setScope("future")} /> Pour tous les mois suivants</label>
            <label><input type="radio" checked={scope === "month"} onChange={() => setScope("month")} /> Pour ce mois seulement</label>
          </fieldset>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="primary" onClick={save} disabled={!v.name || !v.amount}>Enregistrer</Button>
          {!isNew && <Button onClick={remove}>Retirer</Button>}
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
        </div>
      </div>
    </div>
  );
}
