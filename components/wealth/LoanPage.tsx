"use client";
// Fiche d'un prêt : ce qui reste à rembourser, l'échéancier, le remboursement anticipé (simulé avant d'être enregistré).
// Une seule source : l'échéancier rejoué avec les remboursements anticipés datés (lib/finance/loan).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import Drawer from "@/components/ui/Drawer";
import Facts, { type Fact } from "@/components/ui/Facts";
import FormField from "@/components/ui/FormField";
import PageHeader from "@/components/ui/PageHeader";
import RowMenu from "@/components/ui/RowMenu";
import Statement from "@/components/ui/Statement";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import AssetForm from "@/components/wealth/AssetForm";
import AssetsDebtsChart from "@/components/wealth/AssetsDebtsChart";
import LoanForm from "@/components/wealth/LoanForm";
import type { Asset, Loan } from "@/components/wealth/types";
import { errorOf, sendJson } from "@/lib/api";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { useCouple } from "@/lib/couple/client";
import { localToday } from "@/lib/dates";
import { loanStateAt, loanTimeline, simulatePrepayment } from "@/lib/finance/loan";
import { formatDate, formatMonthYear, formatPctSmart } from "@/lib/format";
import { parseAmount } from "@/lib/fplan/parseCellInput";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

const nextMonth = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth() + 1, 1); };
/** État du prêt aujourd'hui et mensualités à venir. */
export function loanNow(l: Loan) {
  const st = loanStateAt(l, new Date()); const from = nextMonth();
  const schedule = st.remainingBalance > 0.005 ? loanTimeline(l).rows.filter((r) => r.date >= from) : [];
  const last = schedule[schedule.length - 1];
  return { st, schedule, end: last && last.balance <= 0.005 ? last.date : null, interest: schedule.reduce((x, r) => x + r.interest, 0) };
}
export function loanFacts(l: Loan): Fact[] {
  const n = loanNow(l);
  return [
    { label: "Reste", value: <Amount value={n.st.remainingBalance} digits={0} /> }, { label: "Mensualité", value: <Amount value={l.monthlyPayment} /> },
    { label: "Taux", value: formatPctSmart(l.interestRatePct, 2) }, { label: "Fin", value: n.end ? formatMonthYear(n.end, "short") : "—" },
  ];
}

export default function LoanPage({ id }: { id: string }) {
  const s = useWealthSnapshot(); const router = useRouter(); const confirm = useConfirm(); const toast = useToast();
  const [form, setForm] = useState<"edit" | "prepay" | "asset" | null>(null);
  const { locked, members } = useCouple(); // vue d'un prénom : consultation
  const l = (s.debts as Loan[]).find((x) => x.id === id);
  const n = useMemo(() => (l ? loanNow(l) : null), [l]);
  const points = useMemo(() => {
    if (!l) return [];
    const rows = loanTimeline(l).rows; const step = Math.max(1, Math.ceil(rows.length / 60)); const start = new Date(l.startDate);
    const lab = (d: Date) => `${MONTH_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
    return [{ label: lab(start), assets: l.amount, debts: 0 }, ...rows.filter((_, i) => i % step === step - 1 || i === rows.length - 1).map((r) => ({ label: lab(r.date), assets: Math.round(r.balance), debts: 0 }))];
  }, [l]);

  if (s.loading) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  if (!l || !n) return <EmptyState title="Prêt introuvable" action={<Link href="/patrimoine" className="underline">Patrimoine</Link>} />;
  const asset = (s.privateInvestments as Asset[]).find((a) => a.id === l.assetId);
  async function remove() {
    if (!(await confirm({ title: `Supprimer « ${l!.name} » ?`, message: "Sa charge fixe est supprimée aussi. Les montants déjà saisis sont conservés.", confirmLabel: "Supprimer", danger: true }))) return;
    const r = await sendJson(`/api/debts/${id}`, "DELETE");
    if (!r.ok) return toast(await errorOf(r), "error");
    toast("Prêt supprimé"); s.refresh(); router.push("/patrimoine");
  }
  const refresh = () => { setForm(null); s.refresh(); };

  return (
    <div className="rise space-y-9">
      <PageHeader title={l.name} back={{ href: "/patrimoine", label: "Patrimoine" }}>
        {n.st.remainingBalance > 0.005 && !locked && <Button variant="primary" onClick={() => setForm("prepay")}>Rembourser en avance</Button>}
        {!locked && <RowMenu label="Autres actions" actions={[{ label: "Modifier", icon: "edit", onClick: () => setForm("edit") }, { label: "Supprimer", icon: "delete", destructive: true, onClick: remove }]} />}
      </PageHeader>
      <Statement owner={members ? l.ownerId ?? null : undefined} label="Reste à rembourser" value={n.st.remainingBalance} aside={[{ label: "Emprunté", value: l.amount }, { label: "Intérêts à venir", value: n.interest }]}
        status={n.st.insufficientPayment ? [{ text: "Mensualité inférieure aux intérêts" }] : undefined}>
        {points.length > 2 && <div className="mt-6"><AssetsDebtsChart title="Capital restant dû" names={["Restant dû", "—"]} points={points} height={200} /></div>}
      </Statement>
      <Facts title="Prêt" items={[...loanFacts(l).slice(1), { label: "Début", value: formatDate(l.startDate) },
        { label: "Actif financé", value: asset ? <Link href={`/patrimoine/actifs/${asset.id}`} className="underline underline-offset-2">{asset.name}</Link> : <button type="button" className="text-accent-strong underline underline-offset-2" onClick={() => setForm("asset")}>Ajouter le bien</button> }]} />
      {l.prepayments.length > 0 && (
        <section aria-labelledby="h-pre"><h2 id="h-pre" className="text-h2 text-ink mb-2">Remboursements anticipés</h2>
          <ul className="divide-y divide-line border-y border-line text-sm">{l.prepayments.map((p) => <li key={p.id} className="flex justify-between gap-4 py-2"><span className="text-muted tabular-nums">{formatDate(p.date)}{p.note ? ` · ${p.note}` : ""}</span><Amount value={p.amount} className="font-medium" /></li>)}</ul></section>
      )}
      {n.schedule.length > 0 && (
        <details><summary className="cursor-pointer text-h2 text-ink">Échéancier <span className="text-small font-normal text-muted">{n.schedule.length} mois</span></summary>
          <div className="mt-3 max-h-96 overflow-auto border-y border-line"><table className="w-full text-small">
            <thead className="sticky top-0 bg-canvas"><tr className="text-caption text-muted"><th className="text-left font-normal py-1.5">Mois</th><th className="text-right font-normal">Intérêts</th><th className="text-right font-normal">Capital</th><th className="text-right font-normal">Reste</th></tr></thead>
            <tbody className="divide-y divide-line">{n.schedule.map((r) => <tr key={r.date.toISOString()}><td className="py-1.5">{formatMonthYear(r.date, "short")}</td><td className="text-right"><Amount value={r.interest} /></td><td className="text-right"><Amount value={r.principal} /></td><td className="text-right"><Amount value={r.balance} /></td></tr>)}</tbody>
          </table></div></details>
      )}
      {form === "edit" && <LoanForm loan={l} assets={s.privateInvestments as Asset[]} onClose={() => setForm(null)} onSaved={refresh} />}
      {form === "asset" && <AssetForm loan={l} loans={s.debts as Loan[]} onClose={() => setForm(null)} onSaved={(a) => { refresh(); router.push(`/patrimoine/actifs/${a}`); }} />}
      {form === "prepay" && <Prepay loan={l} balance={n.st.remainingBalance} onClose={() => setForm(null)} onSaved={refresh} />}
    </div>
  );
}

function Prepay({ loan, balance, onClose, onSaved }: { loan: Loan; balance: number; onClose: () => void; onSaved: () => void }) {
  const toast = useToast(); const [v, setV] = useState(""); const [date, setDate] = useState(localToday()); const [note, setNote] = useState("");
  const amount = parseAmount(v) ?? 0; const all = amount >= balance - 0.005;
  const sim = amount > 0 ? simulatePrepayment(balance, loan.interestRatePct, loan.monthlyPayment, Math.min(amount, balance), nextMonth()) : null;
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!(amount > 0)) return;
    const r = await sendJson(`/api/debts/${loan.id}/prepayments`, "POST", { date: new Date(date).toISOString(), amount, note: note || undefined, closeDebt: all });
    if (!r.ok) return toast(await errorOf(r), "error");
    toast(all ? "Prêt soldé" : "Remboursement enregistré"); onSaved();
  }
  return (
    <Drawer open title="Rembourser en avance" onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" type="submit" form="prepay-form" disabled={!(amount > 0)}>{all ? "Solder le prêt" : "Enregistrer"}</Button></>}>
      <form id="prepay-form" onSubmit={save} className="grid grid-cols-2 gap-x-3 gap-y-4">
        <FormField label="Montant"><input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} className="text-right tabular-nums" /></FormField>
        <FormField label="Date"><input type="date" value={date} max={localToday()} onChange={(e) => setDate(e.target.value)} /></FormField>
        <FormField label="Note" wide><input value={note} onChange={(e) => setNote(e.target.value)} /></FormField>
      </form>
      <Button className="mt-3" size="sm" onClick={() => setV(String(Math.round(balance * 100) / 100).replace(".", ","))}>Tout le solde</Button>
      {sim && <div className="mt-6"><Facts items={[{ label: "Intérêts évités", value: <Amount value={sim.interestSaved} /> }, { label: "Nouvelle fin", value: sim.endAfter ? formatMonthYear(sim.endAfter, "short") : "—" }, { label: "Mois en moins", value: sim.monthsSaved }]} /></div>}
    </Drawer>
  );
}
