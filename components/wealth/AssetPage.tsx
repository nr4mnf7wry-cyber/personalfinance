"use client";
// Fiche d'un actif : sa valeur face au prêt qui le finance, ses estimations, ses faits. Valeur : lib/finance/assets.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import Drawer from "@/components/ui/Drawer";
import Facts from "@/components/ui/Facts";
import FormField from "@/components/ui/FormField";
import PageHeader from "@/components/ui/PageHeader";
import RowMenu from "@/components/ui/RowMenu";
import Signed from "@/components/ui/Signed";
import Statement from "@/components/ui/Statement";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import AssetForm from "@/components/wealth/AssetForm";
import AssetsDebtsChart from "@/components/wealth/AssetsDebtsChart";
import { loanFacts } from "@/components/wealth/LoanPage";
import type { Asset, Loan } from "@/components/wealth/types";
import { errorOf, sendJson } from "@/lib/api";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { useCouple } from "@/lib/couple/client";
import { localToday } from "@/lib/dates";
import { asKind, ASSET_KIND_LABEL, assetValueAt } from "@/lib/finance/assets";
import { debtRemaining } from "@/lib/finance/metrics";
import { monthEnd } from "@/lib/finance/wealth";
import { formatDate, formatPct } from "@/lib/format";
import { parseAmount } from "@/lib/fplan/parseCellInput";
import { rateOf } from "@/lib/fx/rates";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

export default function AssetPage({ id }: { id: string }) {
  const s = useWealthSnapshot(); const router = useRouter(); const confirm = useConfirm(); const toast = useToast();
  const [form, setForm] = useState<"edit" | "estimate" | "close" | null>(null);
  const { view, locked, members, nameOf } = useCouple(); // vue d'un prénom : consultation
  const a = (s.privateInvestments as Asset[]).find((x) => x.id === id);
  const loans = useMemo(() => (s.debts as Loan[]).filter((l) => l.assetId === id), [s.debts, id]);
  const rate = a ? rateOf(s.rates, a.currency) : 0;
  const end = useMemo(() => (a?.closedAt ? new Date(a.closedAt) : new Date()), [a?.closedAt]);

  // Une valeur par fin de mois, de l'achat à aujourd'hui (60 points au plus)
  const points = useMemo(() => {
    if (!a || !rate) return [];
    const start = new Date(a.startDate); const months = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth();
    const step = Math.max(1, Math.ceil(months / 60)); const at = (d: Date) => ({ label: `${MONTH_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, assets: Math.round(assetValueAt(a, d) * rate), debts: Math.round(debtRemaining(loans, d)) });
    const out = [at(start)];
    for (let k = months % step; k < months; k += step) { const d = monthEnd(start.getFullYear(), start.getMonth() + 1 + k); if (d > start && d < end) out.push(at(d)); }
    out.push(at(end)); return out;
  }, [a, rate, loans, end]);

  if (s.loading) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  if (!a) return <EmptyState title="Actif introuvable" action={<Link href="/patrimoine" className="underline">Patrimoine</Link>} />;

  const value = rate ? (a.closedAt && a.closedAmount != null ? a.closedAmount : assetValueAt(a, end)) * rate : null;
  const debt = a.closedAt ? 0 : debtRemaining(loans, end);
  const share = a.ownershipPct / 100; const paid = a.amountInvested * share * rate;
  const estimates = [...a.valuations].filter((v) => v.note !== "Valeur initiale").sort((x, y) => y.date.localeCompare(x.date));
  const last = estimates[0];
  const done = (m: string) => { setForm(null); toast(m); s.refresh(); };
  const act = async (r: Promise<Response>, ok: string) => { const x = await r; if (x.ok) done(ok); else toast(await errorOf(x), "error"); };
  async function remove() {
    if (!(await confirm({ title: `Supprimer « ${a!.name} » ?`, message: "Ses estimations sont supprimées aussi. Le prêt lié est conservé.", confirmLabel: "Supprimer", danger: true }))) return;
    const r = await sendJson(`/api/private-investments/${id}`, "DELETE");
    if (!r.ok) return toast(await errorOf(r), "error");
    toast("Actif supprimé"); s.refresh(); router.push("/patrimoine");
  }

  return (
    <div className="rise space-y-9">
      <PageHeader title={a.name} back={{ href: "/patrimoine", label: "Patrimoine" }}>
        {!a.closedAt && !locked && <Button variant="primary" onClick={() => setForm("estimate")}>Nouvelle estimation</Button>}
        {!locked && <RowMenu label="Autres actions" actions={[
          { label: "Modifier", icon: "edit", onClick: () => setForm("edit") },
          a.closedAt ? { label: "Rouvrir", icon: "view", onClick: () => act(sendJson(`/api/private-investments/${id}`, "PATCH", { closedAt: null, closedAmount: null }), "Actif rouvert") }
            : { label: "Vendu", icon: "hide", onClick: () => setForm("close") },
          { label: "Supprimer", icon: "delete", destructive: true, onClick: remove },
        ]} />}
      </PageHeader>
      <Statement owner={members ? a.ownerId ?? null : undefined} label={a.closedAt ? `Vendu le ${formatDate(a.closedAt)}` : ASSET_KIND_LABEL[asKind(a.kind)]} value={value == null ? null : value - debt} unknown="Taux de change manquant"
        explain={value != null && paid > 0 ? <><Signed value={value - paid} /> <span className="tabular-nums">({formatPct(((value - paid) / paid) * 100, 1, true)})</span> depuis l&apos;achat</> : undefined}
        aside={debt > 0 && value != null ? [{ label: "Valeur", value }, { label: "Prêt", value: debt }] : undefined}>
        {points.length > 1 && <div className="mt-6"><AssetsDebtsChart title="Valeur et prêt" names={["Valeur", "Prêt"]} points={points} /></div>}
      </Statement>

      <Facts title="Valeur" items={[
        { label: "Achat", value: <Amount value={a.amountInvested} digits={0} currency={a.currency} />, sub: formatDate(a.startDate) },
        { label: "Dernière estimation", value: last ? <Amount value={last.estimatedValue} digits={0} currency={a.currency} /> : "—", sub: last && formatDate(last.date) },
        { label: "Évolution par an", value: a.evolutionPct == null ? "—" : formatPct(a.evolutionPct, 1, true) },
        { label: members ? view ? `Part de ${nameOf(view)}` : "Part détenue" : "Ma part", value: formatPct(a.ownershipPct, 0) },
      ]} />
      {loans.map((l) => <div key={l.id}><Facts title={l.name} items={loanFacts(l)} /><Link href={`/patrimoine/prets/${l.id}`} className="inline-block mt-3 text-small text-accent-strong hover:underline">Échéancier</Link></div>)}
      {estimates.length > 0 && (
        <section aria-labelledby="h-est"><h2 id="h-est" className="text-h2 text-ink mb-2">Estimations</h2>
          <ul className="divide-y divide-line border-y border-line text-sm">{estimates.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-4 py-2"><span className="text-muted tabular-nums">{formatDate(v.date)}{v.note ? ` · ${v.note}` : ""}</span>
              <span className="flex items-center gap-1"><Amount value={v.estimatedValue} digits={0} currency={a.currency} className="font-medium" />
                <RowMenu label={`Actions, estimation du ${formatDate(v.date)}`} actions={[{ label: "Supprimer", icon: "delete", destructive: true, onClick: () => act(sendJson(`/api/private-investments/${id}/valuations/${v.id}`, "DELETE"), "Estimation supprimée") }]} /></span>
            </li>))}</ul>
        </section>
      )}

      {form === "edit" && <AssetForm asset={a} loans={s.debts as Loan[]} onClose={() => setForm(null)} onSaved={() => { setForm(null); s.refresh(); }} />}
      {form === "estimate" && <ValueDrawer title="Nouvelle estimation" label={a.ownershipPct < 100 ? "Valeur totale" : "Valeur"} onClose={() => setForm(null)} onSave={(date, v) => act(sendJson(`/api/private-investments/${id}/valuations`, "POST", { date, estimatedValue: v }), "Estimation enregistrée")} />}
      {form === "close" && <ValueDrawer title="Vendu" label="Montant reçu" onClose={() => setForm(null)} onSave={(date, v) => act(sendJson(`/api/private-investments/${id}`, "PATCH", { closedAt: date, closedAmount: v }), "Vente enregistrée")} />}
    </div>
  );
}

function ValueDrawer({ title, label, onClose, onSave }: { title: string; label: string; onClose: () => void; onSave: (date: string, v: number) => void }) {
  const [v, setV] = useState(""); const [date, setDate] = useState(localToday()); const amount = parseAmount(v);
  return (
    <Drawer open title={title} onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" type="submit" form="value-form" disabled={amount == null || amount < 0}>Enregistrer</Button></>}>
      <form id="value-form" className="grid grid-cols-2 gap-x-3 gap-y-4" onSubmit={(e) => { e.preventDefault(); if (amount != null && amount >= 0) onSave(new Date(date + "T12:00:00").toISOString(), amount); }}>
        <FormField label={label}><input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} className="text-right tabular-nums" /></FormField>
        <FormField label="Date"><input type="date" value={date} max={localToday()} onChange={(e) => setDate(e.target.value)} /></FormField>
      </form>
    </Drawer>
  );
}
