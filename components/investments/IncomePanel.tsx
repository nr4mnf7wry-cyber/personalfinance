"use client";
// Opérations : dividendes (saisie et liste) et, par année, dividendes nets, précompte retenu et coûts de transaction.
import { useMemo, useState } from "react";
import OwnerPicker, { useOwnerField } from "@/components/couple/OwnerPicker";
import { OwnerMark } from "@/components/couple/Rings";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import { errorOf, sendJson } from "@/lib/api";
import type { Owner } from "@/lib/couple/names";
import { localToday } from "@/lib/dates";
import { formatDate, num } from "@/lib/format";
import { rateOf } from "@/lib/fx/rates";
import { msg } from "@/lib/i18n/investments";

function F({ t, children }: { t: string; children: React.ReactNode }) {
  return <label className="block"><span className="text-xs text-muted">{t}</span><span className="block mt-1">{children}</span></label>;
}

export default function IncomePanel({ snapshot: s, onChanged }: { snapshot: any; onChanged: () => void }) {
  const confirmDialog = useConfirm();
  const [form, setForm] = useState({ instrumentId: "", date: localToday(), gross: "", withholdingTax: "", currency: "EUR" });
  const [err, setErr] = useState<string | null>(null);
  const own = useOwnerField(undefined); const [owner, setOwner] = useState<Owner | undefined>(undefined);

  // Par année : dividendes (brut, précompte, net) et coûts de transaction (courtage, TOB, autres)
  const byYear = useMemo(() => {
    const m = new Map<number, { gross: number; wht: number; net: number; fees: number; tob: number; other: number }>();
    const get = (y: number) => m.get(y) ?? (m.set(y, { gross: 0, wht: 0, net: 0, fees: 0, tob: 0, other: 0 }), m.get(y)!);
    for (const d of s.dividends) { const r = rateOf(s.rates, d.currency), y = get(new Date(d.date).getFullYear()); y.gross += d.gross * r; y.wht += d.withholdingTax * r; y.net += d.net * r; }
    for (const t of s.transactions) { const r = rateOf(s.rates, t.currency), y = get(new Date(t.date).getFullYear()); y.fees += (t.fees ?? 0) * r; y.tob += (t.tob ?? 0) * r; y.other += (t.otherTaxes ?? 0) * r; }
    return Array.from(m.entries()).sort((a, b) => b[0] - a[0]);
  }, [s.dividends, s.transactions, s.rates]);

  const instOf = (id: string) => s.instruments.find((i: any) => i.id === id);
  async function addDividend(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    if (own.needed && owner === undefined) { setErr("À qui ?"); return; }
    const r = await sendJson("/api/dividends", "POST", { ...own.body(owner),
      instrumentId: form.instrumentId, date: new Date(form.date + "T12:00:00").toISOString(), gross: Number(form.gross), withholdingTax: Number(form.withholdingTax) || 0,
      currency: instOf(form.instrumentId)?.currency ?? form.currency,
    });
    if (!r.ok) { setErr(await errorOf(r, "Erreur")); return; }
    setForm((f) => ({ ...f, gross: "", withholdingTax: "" })); onChanged();
  }
  async function removeDividend(id: string) {
    if (!(await confirmDialog({ title: msg("investments.incomeCostsPanel.supprimer_ce_dividende"), confirmLabel: "Supprimer", danger: true }))) return;
    await sendJson(`/api/dividends/${id}`, "DELETE"); onChanged();
  }

  return (
    <div className="space-y-10">
      <section aria-labelledby="h-div">
        <h2 id="h-div" className="text-base font-semibold mb-3">{msg("investments.incomeCostsPanel.dividendes_et_distributions")}</h2>
        <form onSubmit={addDividend} data-edit className="card p-4 grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
          {own.needed && <div className="col-span-2 md:col-span-5 max-w-sm"><OwnerPicker value={owner} onChange={setOwner} /></div>}
          <div className="col-span-2"><F t="Instrument"><select className={inputClass} required value={form.instrumentId} onChange={(e) => setForm({ ...form, instrumentId: e.target.value })}>
            <option value="">{msg("investments.incomeCostsPanel.choisir")}</option>{s.instruments.map((i: any) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select></F></div>
          <F t="Date"><input type="date" className={inputClass} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></F>
          <F t="Brut"><input type="number" step="0.01" min="0" className={`${inputClass} text-right`} required value={form.gross} onChange={(e) => setForm({ ...form, gross: e.target.value })} /></F>
          <F t="Précompte retenu"><input type="number" step="0.01" min="0" className={`${inputClass} text-right`} value={form.withholdingTax} onChange={(e) => setForm({ ...form, withholdingTax: e.target.value })} /></F>
          <div className="col-span-2 md:col-span-5 flex items-center gap-3"><Button type="submit" variant="secondary">{msg("investments.privateInvestments.ajouter")}</Button>{err && <span role="alert" className="text-sm text-negative">{err}</span>}</div>
        </form>
        {s.dividends.length > 0 && (
          <ul className="mt-3 card divide-y divide-line text-sm">
            {s.dividends.map((d: any) => (
              <li key={d.id} className="px-4 py-2 flex flex-wrap gap-x-4 items-center tabular-nums">
                <span className="w-24 text-muted">{formatDate(d.date)}</span>
                <span className="flex-1 flex items-center gap-2">{instOf(d.instrumentId)?.name}<OwnerMark owner={d.ownerId ?? null} /></span>
                <span className="text-muted text-xs">brut {num(d.gross, 2)} · précompte {num(d.withholdingTax, 2)}</span>
                <span className="font-medium w-24 text-right">{num(d.net, 2)} {d.currency}</span>
                <Button data-edit variant="ghost" onClick={() => removeDividend(d.id)} aria-label={msg("investments.incomeCostsPanel.supprimer_le_dividende")}>{msg("investments.debtsClient.supprimer")}</Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="h-year">
        <h2 id="h-year" className="text-base font-semibold mb-3">{msg("investments.incomeCostsPanel.revenus_et_couts_par")}</h2>
        {(
          <ul className="card divide-y divide-line text-sm">
            {byYear.map(([y, v]) => (
              <li key={y} className="px-4 sm:px-5 py-3 grid grid-cols-2 sm:grid-cols-[60px_repeat(3,1fr)] gap-x-4 gap-y-1 tabular-nums">
                <span className="font-semibold col-span-2 sm:col-span-1">{y}</span>
                <span><span className="text-xs text-muted block">{msg("investments.incomeCostsPanel.dividendes_nets")}</span><Amount value={v.net} /></span>
                <span><span className="text-xs text-muted block">{msg("investments.taxYearView.precompte_retenu")}</span><Amount value={v.wht} /> <span className="text-xs text-muted">{msg("investments.estateClient.sur")}<Amount value={v.gross} />{msg("investments.incomeCostsPanel.brut")}</span></span>
                <span><span className="text-xs text-muted block">{msg("investments.incomeCostsPanel.couts_de_transaction")}</span><Amount value={v.fees + v.tob + v.other} /> <span className="text-xs text-muted">{msg("investments.incomeCostsPanel.dont_tob")}<Amount value={v.tob} /></span></span>
              </li>
            ))}
          </ul>
        )}
      </section>

    </div>
  );
}
