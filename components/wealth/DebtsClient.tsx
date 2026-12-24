"use client";
import { useEffect, useState } from "react";
import { Note } from "@/components/help/Help";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import Drawer from "@/components/ui/Drawer";
import { inputClass } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import RowMenu, { type RowAction } from "@/components/ui/RowMenu";
import Statement from "@/components/ui/Statement";
import { PageSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { getJson, sendJson } from "@/lib/api";
import { DEBT_TYPE_LABELS, loanStateAt, loanTimeline, simulatePrepayment, type LoanState, type ScheduleRow } from "@/lib/finance/loan";
import { formatDate, formatMonthYear, formatPctSmart } from "@/lib/format";
import { msg } from "@/lib/i18n/wealth";

type Prepayment = { id: string; date: string; amount: number; note?: string };
type Debt = {
  id: string;
  name: string;
  type: string;
  startDate: string;
  amount: number;
  interestRatePct: number;
  durationMonths: number;
  monthlyPayment: number;
  notes?: string;
  prepayments: Prepayment[];
};

const emptyForm = {
  name: "", type: "car", startDate: new Date().toISOString().slice(0, 10),
  amount: "", interestRatePct: "", durationMonths: "", monthlyPayment: "", notes: "",
};

export default function DebtsClient() {
  const confirmDialog = useConfirm();
  const [debts, setDebts] = useState<Debt[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [prepayingId, setPrepayingId] = useState<string | null>(null);
  const [prepayForm, setPrepayForm] = useState({ date: new Date().toISOString().slice(0, 10), amount: "", note: "" });
  const [detailId, setDetailId] = useState<string | null>(null);
  const toast = useToast();

  function refetch() {
    return getJson("/api/debts").then((data) => { setDebts(data); setLoading(false); });
  }
  useEffect(() => { refetch(); }, []);

  function startEdit(d: Debt) {
    setDetailId(null);
    setEditingId(d.id);
    setForm({
      name: d.name, type: d.type, startDate: d.startDate.slice(0, 10),
      amount: String(d.amount), interestRatePct: String(d.interestRatePct),
      durationMonths: String(d.durationMonths), monthlyPayment: String(d.monthlyPayment),
      notes: d.notes ?? "",
    });
    setShowForm(true);
  }

  function cancelForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name || !form.amount || !form.durationMonths || !form.monthlyPayment) return;
    const n = (v: string) => Number(v.replace(",", "."));
    const body = JSON.stringify({
      name: form.name,
      type: form.type,
      startDate: new Date(form.startDate).toISOString(),
      amount: n(form.amount),
      interestRatePct: n(form.interestRatePct) || 0,
      durationMonths: n(form.durationMonths),
      monthlyPayment: n(form.monthlyPayment),
      notes: form.notes || undefined,
    });
    const res = editingId
      ? await fetch(`/api/debts/${editingId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body })
      : await fetch("/api/debts", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    if (res.ok) {
      toast(editingId ? "Dette mise à jour." : "Dette ajoutée.");
      cancelForm();
      refetch();
    } else toast("Enregistrement impossible.", "error");
  }

  async function handleDelete(id: string) {
    if (!(await confirmDialog({ title: msg("wealth.debtsClient.supprimer_cette_dette"), message: "La catégorie de dépense fixe liée sera aussi supprimée. L’historique déjà saisi est conservé.", confirmLabel: "Supprimer", danger: true }))) return;
    const r = await sendJson(`/api/debts/${id}`, "DELETE");
    toast(r.ok ? "Dette supprimée." : "Suppression impossible.", r.ok ? "success" : "error");
    refetch();
  }

  function totalPrepaid(d: Debt) {
    return d.prepayments.reduce((s, p) => s + p.amount, 0);
  }

  async function handleAddPrepayment(debtId: string, closeDebt: boolean) {
    if (!prepayForm.amount) return;
    await sendJson(`/api/debts/${debtId}/prepayments`, "POST", {
        date: new Date(prepayForm.date).toISOString(),
        amount: Number(prepayForm.amount.replace(",", ".")),
        note: prepayForm.note || undefined,
        closeDebt,
      });
    setPrepayingId(null);
    setPrepayForm({ date: new Date().toISOString().slice(0, 10), amount: "", note: "" });
    toast(closeDebt ? "Remboursement enregistré, dette soldée." : "Remboursement anticipé enregistré.");
    refetch();
  }

  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const rowsData = debts.map((d) => {
    const prepaid = totalPrepaid(d);
    // une seule source : échéancier rejoué avec les remboursements anticipés datés (lib/finance/loan)
    const st = loanStateAt(d, now);
    const schedule = st.remainingBalance > 0.005 ? loanTimeline(d).rows.filter((r) => r.date >= nextMonth) : [];
    const last = schedule[schedule.length - 1];
    const end = last && last.balance <= 0.005 ? last.date : null;
    const remainingInterest = schedule.reduce((x, r) => x + r.interest, 0);
    const repaidPct = d.amount > 0 ? Math.min(Math.max(((d.amount - st.remainingBalance) / d.amount) * 100, 0), 100) : 0;
    return { d, st, prepaid, schedule, end, remainingInterest, repaidPct, active: st.remainingBalance > 0.005 };
  });
  const active = rowsData.filter((r) => r.active);
  const totals = {
    remaining: active.reduce((x, r) => x + r.st.remainingBalance, 0),
    monthly: active.reduce((x, r) => x + r.d.monthlyPayment, 0),
    interest: active.reduce((x, r) => x + r.remainingInterest, 0),
    end: active.reduce<Date | null>((m, r) => (r.end && (!m || r.end > m) ? r.end : m), null),
  };
  const detail = rowsData.find((r) => r.d.id === detailId) ?? null;
  const monthYear = (x: Date | null) => (x ? formatMonthYear(x, "long") : "—");

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-8">
      <PageHeader title={msg("wealth.debtsClient.dettes")}>
        <Button variant="primary" onClick={() => { cancelForm(); setShowForm(true); }}>{msg("wealth.debtsClient.ajouter_une_dette")}</Button>
      </PageHeader>

      <Statement label={msg("wealth.debtsClient.capital_restant_du")} value={totals.remaining} unknown="Aucune dette en cours"
        aside={active.length ? [{ label: msg("wealth.debtsClient.mensualites"), value: totals.monthly, sub: "par mois" },
          { label: msg("wealth.debtsClient.interets_restant_a_payer"), value: totals.interest, sub: totals.interest < 0.005 ? "financement sans intérêt" : "selon l'échéancier" }] : undefined}
        explain={active.length ? <>Au {formatDate(now)}, remboursements anticipés déduits · fin du dernier remboursement : <span className="text-ink">{monthYear(totals.end)}</span></> : undefined} />

      <section aria-labelledby="h-debts">
        <h2 id="h-debts" className="text-h2 text-ink mb-2">{active.length} dette{active.length > 1 ? "s" : ""} active{active.length > 1 ? "s" : ""}{rowsData.length > active.length ? ` · ${rowsData.length - active.length} soldée${rowsData.length - active.length > 1 ? "s" : ""}` : ""}</h2>
        {rowsData.length === 0 ? (
          <p className="text-small text-muted border-y border-line py-6 text-center">{msg("wealth.debtsClient.aucune_dette_enregistree")}</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            <li aria-hidden="true" className="hidden md:grid grid-cols-[minmax(0,1.6fr)_0.8fr_0.9fr_1fr_1.5fr_44px] gap-4 py-2 text-caption text-muted">
              <span>{msg("wealth.debtsClient.dette")}</span><span className="text-right">{msg("wealth.debtsClient.taux")}</span><span className="text-right">{msg("wealth.debtsClient.mensualite")}</span><span className="text-right">{msg("wealth.debtsClient.restant_du")}</span><span>{msg("wealth.debtsClient.rembourse")}</span><span />
            </li>
            {rowsData.map(({ d, st, prepaid, end, repaidPct, active: isActive }) => (
              <li key={d.id} className="py-3 grid grid-cols-2 md:grid-cols-[minmax(0,1.6fr)_0.8fr_0.9fr_1fr_1.5fr_44px] gap-x-4 gap-y-1.5 items-center text-small">
                <span className="col-span-2 md:col-span-1 min-w-0 flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <button type="button" className="font-medium text-ink hover:underline underline-offset-2 text-left" onClick={() => setDetailId(d.id)}>{d.name}</button>
                    <span className="block text-caption text-muted">{DEBT_TYPE_LABELS[d.type] ?? d.type} · emprunté <Amount value={d.amount} digits={0} /></span>
                  </span>
                  <span className="md:hidden"><RowMenu label={`Actions pour ${d.name}`} actions={menuFor(d)} /></span>
                </span>
                <span className="md:text-right"><span className="md:hidden text-caption text-muted">{msg("wealth.debtsClient.taux_2")}</span><span className="whitespace-nowrap tabular-nums">{formatPctSmart(d.interestRatePct, 2)}</span>{d.interestRatePct === 0 && <span className="mt-1 ml-1.5 inline-block md:block md:w-fit md:ml-auto rounded bg-info-soft text-info px-1.5 py-0.5 text-caption whitespace-nowrap">{msg("wealth.debtsClient.financement_a_0")}</span>}</span>
                <span className="text-right tabular-nums"><span className="md:hidden text-caption text-muted block">{msg("wealth.debtsClient.mensualite")}</span><Amount value={d.monthlyPayment} digits={0} /></span>
                <span className="text-right tabular-nums font-medium"><span className="md:hidden text-caption text-muted block font-normal">{msg("wealth.debtsClient.restant_du")}</span><Amount value={st.remainingBalance} digits={0} />
                  {prepaid > 0 && <span className="block text-caption text-muted font-normal">{msg("wealth.debtsClient.dont")}<Amount value={prepaid} digits={0} />{msg("wealth.debtsClient.rembourses_en_avance")}</span>}</span>
                <span className="col-span-2 md:col-span-1">
                  {!isActive ? <span className="text-caption text-positive font-medium">{msg("wealth.debtsClient.soldee")}</span> : (
                    <>
                      <span className="flex items-center gap-2">
                        <span className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden" aria-hidden="true"><span className="block h-full bg-ink" style={{ width: `${repaidPct}%` }} /></span>
                        <span className="text-caption tabular-nums text-muted">{formatPctSmart(repaidPct, 0)}</span>
                      </span>
                      <span className="block text-caption text-muted mt-0.5">Fin prévue : {monthYear(end)}</span>
                      {st.insufficientPayment && <span role="status" className="block text-caption text-warning mt-0.5">Mensualité insuffisante : elle ne couvre pas les intérêts, le solde augmente.</span>}
                    </>
                  )}
                </span>
                <span className="hidden md:block text-right"><RowMenu label={`Actions pour ${d.name}`} actions={menuFor(d)} /></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Ajout / modification */}
      <Drawer open={showForm} title={editingId ? "Modifier la dette" : "Nouvelle dette"} onClose={cancelForm}
        footer={<><Button onClick={cancelForm}>{msg("wealth.debtsClient.annuler")}</Button><Button variant="primary" type="submit" form="debt-form">{editingId ? "Enregistrer" : "Ajouter"}</Button></>}>
        <form id="debt-form" onSubmit={handleSubmit} className="grid grid-cols-2 gap-3 text-sm">
          <label className="col-span-2 block"><span className="text-xs text-muted block mb-1">{msg("wealth.debtsClient.nom")}</span><input placeholder={msg("wealth.debtsClient.ex_credit_auto")} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={inputClass} required /></label>
          <label className="block"><span className="text-xs text-muted block mb-1">{msg("wealth.debtsClient.type")}</span>
            <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))} className={inputClass}>{Object.entries(DEBT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="block"><span className="text-xs text-muted block mb-1">{msg("wealth.debtsClient.date_de_debut")}</span><input type="date" value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} className={inputClass} /></label>
          <label className="block"><span className="text-xs text-muted block mb-1">{msg("wealth.debtsClient.montant_emprunte")}</span><input inputMode="decimal" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} className={`${inputClass} text-right`} required /></label>
          <label className="block"><span className="text-xs text-muted block mb-1">{msg("wealth.debtsClient.taux_annuel")}</span><input inputMode="decimal" placeholder={msg("wealth.debtsClient.0_si_financement_a")} value={form.interestRatePct} onChange={(e) => setForm((f) => ({ ...f, interestRatePct: e.target.value }))} className={`${inputClass} text-right`} /></label>
          <label className="block"><span className="text-xs text-muted block mb-1">{msg("wealth.debtsClient.duree_mois")}</span><input inputMode="numeric" value={form.durationMonths} onChange={(e) => setForm((f) => ({ ...f, durationMonths: e.target.value }))} className={`${inputClass} text-right`} required /></label>
          <label className="block"><span className="text-xs text-muted block mb-1">{msg("wealth.debtsClient.mensualite_2")}</span><input inputMode="decimal" value={form.monthlyPayment} onChange={(e) => setForm((f) => ({ ...f, monthlyPayment: e.target.value }))} className={`${inputClass} text-right`} required /></label>
          <label className="col-span-2 block"><span className="text-xs text-muted block mb-1">{msg("wealth.debtsClient.note_facultatif")}</span><input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} className={inputClass} /></label>
          <p className="text-small text-muted">La mensualité sera ajoutée comme dépense fixe « {form.name || "…"} », active jusqu'à la fin théorique du remboursement.</p>
        </form>
      </Drawer>

      {/* Détail : échéancier, remboursement anticipé (simulation puis enregistrement) */}
      <Drawer open={!!detail} title={detail?.d.name ?? ""} onClose={() => { setDetailId(null); setPrepayingId(null); }}>
        {detail && <DebtDetail row={detail} prepayForm={prepayForm} setPrepayForm={setPrepayForm} onPrepay={handleAddPrepayment} startPrepay={prepayingId === detail.d.id} />}
      </Drawer>
    </div>
  );

  function menuFor(d: Debt): RowAction[] {
    return [
      { label: msg("wealth.debtsClient.remboursement_anticipe"), icon: "prepay", onClick: () => { setDetailId(d.id); setPrepayingId(d.id); setPrepayForm({ date: new Date().toISOString().slice(0, 10), amount: "", note: "" }); } },
      { label: msg("wealth.debtsClient.voir_l_echeancier"), icon: "view", onClick: () => setDetailId(d.id) },
      { label: msg("wealth.debtsClient.modifier"), icon: "edit", onClick: () => startEdit(d) },
      { label: msg("wealth.debtsClient.supprimer"), icon: "delete", destructive: true, onClick: () => handleDelete(d.id) },
    ];
  }
}


function DebtDetail({ row, prepayForm, setPrepayForm, onPrepay, startPrepay }: {
  row: { d: Debt; st: LoanState; schedule: ScheduleRow[]; end: Date | null; remainingInterest: number; prepaid: number };
  prepayForm: { date: string; amount: string; note: string }; setPrepayForm: (f: any) => void;
  onPrepay: (id: string, close: boolean) => void; startPrepay: boolean;
}) {
  const { d, st, schedule } = row;
  const extra = Number(prepayForm.amount.replace(",", ".")) || 0;
  const next = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1);
  const sim = extra > 0 ? simulatePrepayment(st.remainingBalance, d.interestRatePct, d.monthlyPayment, Math.min(extra, st.remainingBalance), next) : null;
  const my = (x: Date | null) => (x ? formatMonthYear(x, "short") : "—");
  return (
    <div className="space-y-6 text-small">
      <dl className="grid grid-cols-2 gap-3">
        <div><dt className="text-caption text-muted">{msg("wealth.debtsClient.restant_du")}</dt><dd className="font-semibold tabular-nums"><Amount value={st.remainingBalance} digits={0} /></dd></div>
        <div><dt className="text-caption text-muted">{msg("wealth.debtsClient.taux")}</dt><dd className="font-semibold">{formatPctSmart(d.interestRatePct, 2)}{d.interestRatePct === 0 && <span className="ml-1.5 text-caption text-info">{msg("wealth.debtsClient.financement_a_0_2")}</span>}</dd></div>
        <div><dt className="text-caption text-muted">{msg("wealth.debtsClient.interets_restants")}</dt><dd className="font-semibold tabular-nums"><Amount value={row.remainingInterest} /></dd></div>
        <div><dt className="text-caption text-muted">{msg("wealth.debtsClient.fin_prevue")}</dt><dd className="font-semibold">{my(row.end)}</dd></div>
      </dl>

      {st.insufficientPayment && <p role="status" className="text-caption text-warning">Mensualité insuffisante : elle ne couvre pas les intérêts. Le solde augmente et l'échéancier n'est pas fiable ; vérifiez la mensualité et le taux.</p>}

      <section aria-labelledby="h-prepay" className="rounded-lg border border-line p-3">
        <h3 id="h-prepay" className="text-h3 text-ink">{msg("wealth.debtsClient.remboursement_anticipe")}</h3>
        <Note>{msg("wealth.debtsClient.simulation_mensualite_inchangee_duree")}</Note>
        <div className="grid grid-cols-2 gap-3 mt-3">
          <label className="block"><span className="text-xs text-muted block mb-1">{msg("wealth.debtsClient.montant")}</span><input inputMode="decimal" autoFocus={startPrepay} value={prepayForm.amount} onChange={(e) => setPrepayForm((f: any) => ({ ...f, amount: e.target.value }))} className={`${inputClass} text-right`} /></label>
          <label className="block"><span className="text-xs text-muted block mb-1">{msg("wealth.debtsClient.date")}</span><input type="date" value={prepayForm.date} onChange={(e) => setPrepayForm((f: any) => ({ ...f, date: e.target.value }))} className={inputClass} /></label>
          <label className="col-span-2 block"><span className="text-xs text-muted block mb-1">{msg("wealth.debtsClient.note_facultatif")}</span><input value={prepayForm.note} onChange={(e) => setPrepayForm((f: any) => ({ ...f, note: e.target.value }))} className={inputClass} /></label>
        </div>
        <button type="button" className="mt-2 text-caption text-accent-strong hover:underline" onClick={() => setPrepayForm((f: any) => ({ ...f, amount: String(Math.round(st.remainingBalance * 100) / 100) }))}>{msg("wealth.debtsClient.rembourser_tout_le_solde")}</button>
        {sim && (
          <dl className="mt-3 grid grid-cols-2 gap-2 rounded-md bg-gray-50 p-3">
            <div><dt className="text-caption text-muted">{msg("wealth.debtsClient.interets_economises")}</dt><dd className="font-semibold tabular-nums text-positive"><Amount value={sim.interestSaved} /></dd></div>
            <div><dt className="text-caption text-muted">{msg("wealth.debtsClient.nouvelle_fin")}</dt><dd className="font-semibold">{my(sim.endAfter)} <span className="text-caption text-muted font-normal">({sim.monthsSaved} mois plus tôt)</span></dd></div>
          </dl>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" disabled={!extra} onClick={() => onPrepay(d.id, false)}>{msg("wealth.debtsClient.enregistrer_ce_remboursement")}</Button>
          <Button variant="secondary" disabled={!extra} onClick={() => onPrepay(d.id, true)}>{msg("wealth.debtsClient.enregistrer_et_solder_la")}</Button>
        </div>
        {d.prepayments.length > 0 && (
          <ul className="mt-3 text-caption text-muted space-y-0.5">
            {d.prepayments.map((p) => <li key={p.id}>{formatDate(p.date)} — <Amount value={p.amount} />{p.note ? ` (${p.note})` : ""}</li>)}
          </ul>
        )}
      </section>

      <section aria-labelledby="h-sched">
        <h3 id="h-sched" className="text-h3 text-ink">Échéancier ({schedule.length} mensualité{schedule.length > 1 ? "s" : ""})</h3>
        {schedule.length === 0 ? <p className="text-muted mt-1">{msg("wealth.debtsClient.dette_soldee")}</p> : (
          <div className="mt-2 max-h-80 overflow-auto border-y border-line">
            <table className="w-full text-small">
              <caption className="sr-only">Échéancier de {d.name}</caption>
              <thead className="sticky top-0 bg-surface"><tr className="text-caption text-muted"><th className="text-left font-normal py-1.5">{msg("wealth.patrimoineEnsemble.mois")}</th><th className="text-right font-normal">{msg("wealth.debtsClient.interets")}</th><th className="text-right font-normal">{msg("wealth.debtsClient.capital")}</th><th className="text-right font-normal">{msg("wealth.debtsClient.restant_du")}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {schedule.map((r) => (
                  <tr key={r.date.toISOString()}><td className="py-1.5">{my(r.date)}</td><td className="text-right tabular-nums"><Amount value={r.interest} /></td><td className="text-right tabular-nums"><Amount value={r.principal} /></td><td className="text-right tabular-nums"><Amount value={r.balance} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
