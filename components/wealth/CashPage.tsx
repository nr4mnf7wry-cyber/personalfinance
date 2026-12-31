"use client";
// Comptes : dernier solde connu par compte et total de fin de mois. Les soldes se saisissent dans la Saisie.
import Link from "next/link";
import { useEffect, useState } from "react";
import { useCommonMark } from "@/components/couple/CommonMark";
import OwnerPicker, { useOwnerField } from "@/components/couple/OwnerPicker";
import { OwnerMark } from "@/components/couple/Rings";
import Amount from "@/components/ui/Amount";
import Button, { buttonClass } from "@/components/ui/Button";
import { inputClass } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import Statement from "@/components/ui/Statement";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import AssetsDebtsChart from "@/components/wealth/AssetsDebtsChart";
import { errorOf, getJson, sendJson } from "@/lib/api";
import { MONTH_SHORT } from "@/lib/budget/categories";
import type { Owner } from "@/lib/couple/names";
import { computeWealthEvolution } from "@/lib/finance/wealth";
import { formatDate } from "@/lib/format";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

type Account = { id: string; name: string; ownerId?: string | null };
type Row = { year: number; month: number; endBalance: number | null; accountBalances?: Record<string, number> | null };
export default function CashPage() {
  const mark = useCommonMark("stock");
  const s = useWealthSnapshot(); const [accounts, setAccounts] = useState<Account[] | null>(null);
  useEffect(() => { let live = true; getJson<Account[]>("/api/accounts", []).then((a) => { if (live) setAccounts(a); }); return () => { live = false; }; }, []);
  if (s.loading || !accounts) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  const rows = [...(s.balancesCapped as Row[])].sort((a, b) => b.year - a.year || b.month - a.month);
  const list = accounts.map((a) => { const r = rows.find((x) => x.accountBalances?.[a.id] != null); return { ...a, value: r ? r.accountBalances![a.id] : null, at: r ? `${MONTH_SHORT[r.month - 1]} ${r.year}` : null }; });
  const pts = computeWealthEvolution(s.wealthData, "market", s.referenceDate as Date).slice(-61).map((p) => ({ label: `${MONTH_SHORT[p.month - 1]} ${String(p.year).slice(2)}`, assets: p.liquid, debts: 0 }));
  return (
    <div className="rise space-y-9">
      <PageHeader title="Comptes" back={{ href: "/patrimoine", label: "Patrimoine" }}>
        <Link data-edit href="/plan#repartition" className={buttonClass("secondary")}>Gérer les comptes</Link><Link href="/input" className={buttonClass("primary")}>Mettre à jour</Link>
      </PageHeader>
      <Statement label={s.liquidBalance != null ? `Solde au ${formatDate(s.wealthAsOf)}` : "Solde"} value={s.liquidBalance} unknown="À compléter">
        {pts.filter((p) => p.assets != null).length > 1 && <div className="mt-6"><AssetsDebtsChart title="Solde, fin de mois" mark={mark} names={["Solde", "—"]} points={pts} height={200} /></div>}
      </Statement>
      {list.length > 0 && <ul className="own-list">{list.map((a) => <li key={a.id} className="own-row is-plain"><span className="own-name"><span className="flex items-center gap-2"><OwnerMark owner={a.ownerId ?? null} />{a.name}</span>{a.at && <small>{a.at}</small>}</span><span className="own-value">{a.value == null ? <span className="text-small font-normal text-muted">à compléter</span> : <Amount value={a.value} />}</span></li>)}</ul>}
      <AddAccount open={list.length === 0} onAdded={(a) => setAccounts((l) => [...(l ?? []), a])} />
    </div>
  );
}

/** Nouveau compte : son nom (et à qui il est, à deux) ; le solde se note ensuite dans la Saisie. */
function AddAccount({ open: initial, onAdded }: { open: boolean; onAdded: (a: Account) => void }) {
  const [open, setOpen] = useState(initial); const [name, setName] = useState(""); const [err, setErr] = useState<string | null>(null); const own = useOwnerField(undefined); const [owner, setOwner] = useState<Owner | undefined>(undefined);
  async function add() {
    if (!name.trim()) { setErr("Nom requis"); return; } if (own.needed && owner === undefined) { setErr("À qui ?"); return; }
    const r = await sendJson("/api/accounts", "POST", { name: name.trim(), ...own.body(owner) }).catch(() => null); if (!r?.ok) { setErr(await errorOf(r, "Compte non ajouté")); return; }
    onAdded(await r.json()); setName(""); setOwner(undefined); setErr(null); setOpen(false);
  }
  if (!open) return <Button data-edit size="sm" onClick={() => setOpen(true)}>Ajouter un compte</Button>;
  return (
    <div data-edit className="flex flex-wrap items-center gap-2" role="group" aria-label="Nouveau compte">
      <input aria-label="Nom du compte" placeholder="ex. Compte courant" maxLength={200} className={`${inputClass} w-64`} value={name} onChange={(e) => { setName(e.target.value); setErr(null); }} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
      {own.needed && <div className="w-72"><OwnerPicker compact value={owner} onChange={(v) => { setOwner(v); setErr(null); }} /></div>}
      <Button variant="primary" onClick={add}>Ajouter</Button>
      {err && <p role="alert" className="w-full text-caption text-negative">{err}</p>}
    </div>
  );
}
