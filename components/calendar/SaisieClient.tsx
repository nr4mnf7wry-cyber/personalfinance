"use client";
// + Saisie : le calendrier en mode saisie (ouvert sur aujourd'hui), les soldes de fin de mois, et la vue « Totaux du mois ».
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import SameName from "@/components/budget/SameName";
import { useRevenueOwners } from "@/components/couple/revenue";
import { OwnerMark } from "@/components/couple/Rings";
import Doubles from "@/components/planner/Doubles";
import { monthStart } from "@/components/planner/MonthStart";
import Planner from "@/components/planner/Planner";
import SalaryInline from "@/components/tax/SalaryInline";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import PageHeader from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { errorOf, getJson, sendJson } from "@/lib/api";
import { MONTH_LABELS } from "@/lib/budget/categories";
import { useCouple } from "@/lib/couple/client";
import { useCalendarMonth } from "@/lib/hooks/useCalendarMonth";
import { TAX_PARAMS_UNAVAILABLE } from "@/lib/hooks/useInvestmentData";
import { usePeriod } from "@/lib/hooks/usePeriod";
import { usePlanner } from "@/lib/hooks/usePlanner";
import { useSalaryLedger } from "@/lib/hooks/useSalaryLedger";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { expectedAccountBalances, missingBalances } from "@/lib/savings/balances";
import type { TaxParam } from "@/lib/tax/params";
import { salaryPersonOf } from "@/lib/tax/salary";

const InputClient = dynamic(() => import("@/components/budget/InputClient"), { ssr: false });

export default function SaisieClient() {
  // Vue principale : le planificateur (Calendrier | Liste). « Totaux du mois » (saisie mensuelle par catégorie) reste accessible par le menu.
  const [vue, setVue] = useState<"calendrier" | "totaux">("calendrier");
  useEffect(() => { if (new URLSearchParams(window.location.search).get("vue") === "totaux") setVue("totaux"); }, []);
  const choose = (v: "calendrier" | "totaux") => { setVue(v); const u = new URL(window.location.href); if (v === "totaux") u.searchParams.set("vue", v); else u.searchParams.delete("vue"); window.history.replaceState(window.history.state, "", u.toString()); };
  const { preview } = useCouple();
  if (vue === "totaux" && !preview) return (
    <div className="space-y-4">
      <PageHeader title="Totaux du mois"><Button onClick={() => choose("calendrier")}>← Planificateur</Button></PageHeader>
      <InputClient />
    </div>
  );
  return <SaisieCalendar onTotals={() => choose("totaux")} />;
}

function SaisieCalendar({ onTotals }: { onTotals: () => void }) {
  const { year, month, setPeriod } = usePeriod();
  const toast = useToast();
  const c = usePlanner(year, month, toast);
  const ctx = c.ctx;
  const salary = useSalaryLedger(year);
  // Salaire mensuel illisible ou en échec : signalé (l'estimation en ligne reste masquée, rien n'est écrasé)
  useEffect(() => { if (salary.loadError) toast(salary.loadError, "error", { label: "Réessayer", onClick: salary.reload }); }, [salary.loadError]); // eslint-disable-line react-hooks/exhaustive-deps
  // « + Saisie » : toujours sur aujourd'hui (le planificateur attend ce mois pour ouvrir l'ajout)
  useEffect(() => { if (new URLSearchParams(window.location.search).get("ajouter") === "1") { const t = new Date(); setPeriod(t.getFullYear(), t.getMonth() + 1); } }, [setPeriod]);
  const [params, setParams] = useState<TaxParam[]>([]);
  const { me, preview } = useCouple(); const owners = useRevenueOwners(ctx.cats);
  // Compte à deux : ses fiches de paie, sous ses revenus seulement
  const salaryOf = (cat: { name: string; group: string }) => (cat.group !== "revenus" || !salary.ledger || (owners && owners.ownerOf(cat.name) !== me) ? null : salaryPersonOf(salary.ledger, owners ? owners.short(cat.name) : cat.name));
  // Lecture en échec : « paramètres fiscaux indisponibles » (erreur technique), pas « paramètre absent » pour l'année
  useEffect(() => { getJson<TaxParam[]>("/api/tax-parameters").then(setParams).catch(() => toast(TAX_PARAMS_UNAVAILABLE, "error")); }, [toast]);
  return (
    <div className="space-y-6">
      <PageHeader title="Saisie" menu={[...(preview ? [] : [{ label: "Totaux du mois (par catégorie)", onClick: onTotals }]), { label: "Historique des mois", href: "/input/historique" }, { label: "Charges fixes", href: "/parametres/charges-fixes" }]} />
      {!preview && <MissingBalances onPick={(y, m) => setPeriod(y, m)} />}
      <Doubles onFixed={() => c.reload()} />
      <SameName cats={ctx.cats} onDone={() => { ctx.reload(); c.reload(); }} />
      <Planner p={c} focus="entry" year={year} month={month} onMonth={setPeriod} intro={monthStart(c, { complete: year * 12 + month < new Date().getFullYear() * 12 + new Date().getMonth() + 1, open: false })}
        renderExtra={(cat, amount, date) => cat && salary.ledger && salaryOf(cat) != null ? (
          <SalaryInline ledger={salary.ledger} update={salary.update} encryption={salary.encryption} year={Number(date.slice(0, 4))} month={Number(date.slice(5, 7))}
            person={salaryOf(cat)!} net={amount} params={params} label={cat.name} />) : null} />
      <BalancesCard year={year} month={month} accounts={ctx.accounts} data={c.data} onSaved={() => c.reload()} />
    </div>
  );
}

// Alerte en ligne : soldes de fin de mois manquants (12 derniers mois)
function MissingBalances({ onPick }: { onPick: (y: number, m: number) => void }) {
  const s = useWealthSnapshot();
  const miss = useMemo(() => (s.loading ? [] : missingBalances(s.entriesAll as any[], s.balances as any[])), [s.loading, s.entriesAll, s.balances]);
  if (!miss.length) return null;
  const last = miss[miss.length - 1];
  return (
    <p role="status" className="text-small text-warning">
      <button type="button" className="underline font-medium" onClick={() => onPick(last.year, last.month)}>Comptes à compléter : {miss.slice(-3).map((m) => `${MONTH_LABELS[m.month - 1].toLowerCase()} ${m.year}`).join(", ")}</button>
    </p>
  );
}

// Soldes de fin de mois : la seule saisie restante pour l'épargne. Pré-remplis, confirmés d'un geste.
function BalancesCard({ year, month, accounts, data, onSaved }: { year: number; month: number; accounts: { id: string; name: string; ownerId?: string | null }[]; data: ReturnType<typeof useCalendarMonth>["data"]; onSaved: () => void }) {
  const s = useWealthSnapshot(); const toast = useToast();
  const now = new Date(); const cur = year === now.getFullYear() && month === now.getMonth() + 1;
  const past = year * 12 + month < now.getFullYear() * 12 + now.getMonth() + 1;
  const show = past || (cur && now.getDate() >= 24);
  const prevRow = (s.balances as any[]).find((b) => b.year * 12 + b.month === year * 12 + month - 1) ?? null;
  const t = (s.monthTotals as any[]).find((x) => x.year === year && x.month === month);
  const exp = useMemo(() => expectedAccountBalances({ accounts, prev: prevRow?.accountBalances ?? null, prevTotal: prevRow?.endBalance ?? null,
    days: (data?.days ?? []).map((d) => ({ group: d.group, amount: d.amount, accountId: d.accountId })), undated: (data?.lines ?? []).filter((l) => (l.undated ?? l.amount) > 0).map((l) => ({ group: l.group, amount: l.undated ?? l.amount })),
    netInvested: t?.netInvested ?? 0 }), [accounts, prevRow, data, t]);
  const saved = data?.balance;
  const [vals, setVals] = useState<Record<string, number | null>>({}); const [total, setTotal] = useState<number | null>(null);
  useEffect(() => {
    const ab = (saved?.accountBalances ?? null) as Record<string, number> | null;
    setVals(Object.fromEntries(accounts.map((a) => [a.id, ab?.[a.id] ?? exp.perAccount[a.id] ?? null])));
    setTotal(saved?.endBalance ?? exp.total);
  }, [saved, exp, accounts]);
  if (!show || s.loading) return null;
  const confirmed = !!saved?.confirmedAt;
  // Total des comptes renseignés ; « — » tant qu'aucun ne l'est (vide ≠ 0)
  const known = Object.values(vals).filter((v): v is number => v != null);
  const sumKnown = known.length ? known.reduce((x, v) => x + v, 0) : null;
  async function confirm() {
    const body = accounts.length ? { year, month, accountBalances: vals, confirm: true } : { year, month, endBalance: total, confirm: true };
    if (accounts.length && Object.values(vals).some((v) => v == null)) { toast("Indiquez le solde de chaque compte", "error"); return; }
    const r = await sendJson("/api/balances", "POST", body).catch(() => null);
    if (!r?.ok) { toast(await errorOf(r, "Enregistrement impossible"), "error"); return; }
    toast("Soldes confirmés", "success"); s.refresh(); onSaved();
  }
  return (
    <section aria-label="Soldes de fin de mois" className="space-y-3 border-t border-line pt-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h3">Soldes au {new Date(year, month, 0).getDate()} {MONTH_LABELS[month - 1].toLowerCase()}</h2>
        {confirmed && <span className="text-caption rounded px-1.5 py-0.5 bg-positive-soft text-positive">Confirmés</span>}
      </div>
      {accounts.length ? (
        <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3">
          {accounts.map((a) => <CurrencyInput key={a.id} label={a.name} mark={<OwnerMark owner={a.ownerId ?? null} />} value={vals[a.id] ?? null} quiet onChange={(v) => setVals((x) => ({ ...x, [a.id]: v }))}
            hint={exp.perAccount[a.id] != null && !confirmed ? "Attendu d'après vos saisies" : undefined} />)}
        </div>
      ) : <div className="max-w-xs"><CurrencyInput label="Total de vos comptes (courants et épargne)" value={total} quiet onChange={setTotal} hint={exp.total != null && !confirmed ? "Attendu d'après vos saisies" : undefined} /></div>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button variant="primary" onClick={confirm}>{confirmed ? "Mettre à jour" : "Confirmer"}</Button>
        {accounts.length > 0 && <p className="text-small text-muted">Total {sumKnown == null ? "—" : <Amount value={sumKnown} digits={0} />}</p>}
      </div>
    </section>
  );
}
