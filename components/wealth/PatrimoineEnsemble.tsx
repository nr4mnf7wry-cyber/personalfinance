"use client";
// Patrimoine = actifs − dettes. Un panneau (patrimoine net, courbe actifs / dettes), les trois raisons du dernier
// mouvement, puis une ligne par actif avec ce qui est à moi et ce qui reste à rembourser. Chiffres : lib/finance/wealth
// (total et évolution) et lib/finance/wealthLines (lignes et mouvements), à la même date.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useCommonMark } from "@/components/couple/CommonMark";
import { Rings, useRing } from "@/components/couple/Rings";
import Amount from "@/components/ui/Amount";
import Button, { buttonClass } from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import PageHeader from "@/components/ui/PageHeader";
import Segmented from "@/components/ui/Segmented";
import Signed from "@/components/ui/Signed";
import Statement from "@/components/ui/Statement";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/ui/States";
import AssetForm from "@/components/wealth/AssetForm";
import AssetsDebtsChart from "@/components/wealth/AssetsDebtsChart";
import HouseholdWealth from "@/components/wealth/HouseholdWealth";
import LoanForm from "@/components/wealth/LoanForm";
import Movers from "@/components/wealth/Movers";
import type { Asset, Loan } from "@/components/wealth/types";
import { getJson } from "@/lib/api";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { useCouple } from "@/lib/couple/client";
import type { Owner } from "@/lib/couple/names";
import { ASSET_KIND_LABEL, ownedAt, type AssetKind } from "@/lib/finance/assets";
import { startedBy } from "@/lib/finance/metrics";
import { computeWealthEvolution, valueDate } from "@/lib/finance/wealth";
import { poolsBetween, wealthLinesAt, wealthMoves, withCurrentShares, type WealthLine } from "@/lib/finance/wealthLines";
import { linesByOwner, type OwnerGroup } from "@/lib/finance/wealthOwners";
import { formatDate } from "@/lib/format";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

type Adding = { type: "choose" } | { type: "asset"; kind?: AssetKind; loan?: Loan } | { type: "loan" };
const SPANS = [{ id: "1", label: "1 an" }, { id: "5", label: "5 ans" }] as const;

export default function PatrimoineEnsemble() {
  const s = useWealthSnapshot(); const router = useRouter();
  const [span, setSpan] = useState<"1" | "5">("5"); const [adding, setAdding] = useState<Adding | null>(null);
  const employerIds: Set<string> = s.employer.instrumentIds;
  // Compte à deux, vue commune : mêmes lignes, rangées par propriétaire
  const { members, view, locked } = useCouple(); const ring = useRing(); const grouped = !!members && !view; const mark = useCommonMark("stock");
  const [accounts, setAccounts] = useState<{ id: string; ownerId?: Owner }[] | null>(null);
  useEffect(() => { if (!grouped) return; let live = true; getJson<{ id: string; ownerId?: Owner }[]>("/api/accounts", []).then((a) => { if (live) setAccounts(a); }); return () => { live = false; }; }, [grouped]);

  const evolution = useMemo(() => (s.loading ? [] : computeWealthEvolution(s.wealthData, "market", s.referenceDate as Date)), [s.loading, s.wealthData, s.referenceDate]);
  // Dernier mouvement : entre les deux derniers soldes connus
  const move = useMemo(() => {
    const known = evolution.filter((p) => p.liquid != null); if (known.length < 2) return null;
    const [a, b] = known.slice(-2);
    const received = (y: number, m: number) => (s.monthTotals as { year: number; month: number; employerEquity?: number }[]).find((t) => t.year === y && t.month === m)?.employerEquity ?? 0;
    return wealthMoves(s.wealthData, a, b, received);
  }, [evolution, s.wealthData, s.monthTotals]);
  const lines = useMemo(() => (s.loading ? [] : wealthLinesAt(s.wealthData, s.wealthAsOf, s.liquidBalance, employerIds)), [s.loading, s.wealthData, s.wealthAsOf, s.liquidBalance, employerIds]);
  const before = useMemo(() => {
    if (!move) return new Map<string, number>();
    const liquid = evolution.find((p) => p.year === move.from.year && p.month === move.from.month)?.liquid ?? null;
    // Mois de la mise en commun (vue d'un prénom) : l'évolution de chaque ligne se mesure à part égale
    const joined = poolsBetween(s.wealthData, move.from, move.to);
    return new Map(wealthLinesAt(joined ? withCurrentShares(s.wealthData) : s.wealthData, valueDate(move.from.year, move.from.month, new Date()), joined ? null : liquid, employerIds).filter((l) => l.value != null).map((l) => [l.key, l.value! - l.debt]));
  }, [move, evolution, s.wealthData, employerIds]);

  // Lignes par propriétaire à une date (fin du mois du solde) ; null pour un compte seul ou une vue séparée
  const groupsAt = useMemo(() => (year: number, month: number, at: Date, liquid: number | null): OwnerGroup[] | null => grouped && members && accounts
    ? linesByOwner(s.wealthData, at, liquid, s.balancesCapped.find((b) => b.year === year && b.month === month) as Parameters<typeof linesByOwner>[3], accounts, members, employerIds) : null, [grouped, members, accounts, s.wealthData, s.balancesCapped, employerIds]);
  const groups = useMemo(() => { if (s.loading) return null; const d = s.wealthAsOf as Date; return groupsAt(d.getFullYear(), d.getMonth() + 1, d, s.liquidBalance); }, [s.loading, s.wealthAsOf, s.liquidBalance, groupsAt]);
  const groupsBefore = useMemo(() => {
    if (!move) return new Map<string, number>(); const { year, month } = move.from; const liquid = evolution.find((p) => p.year === year && p.month === month)?.liquid ?? null;
    return new Map((groupsAt(year, month, valueDate(year, month, new Date()), liquid) ?? []).flatMap((g) => g.lines.filter((l) => l.value != null).map((l) => [`${g.owner}|${l.key}`, l.value! - l.debt])));
  }, [move, evolution, groupsAt]);

  if (s.loading || (grouped && !groups)) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;

  const assets = s.privateInvestments as Asset[]; const loans = s.debts as Loan[];
  const saved = (href: string) => { setAdding(null); s.refresh(); router.push(href); };
  const drawer = adding && <AddDrawer adding={adding} setAdding={setAdding} loans={loans} assets={assets} onSaved={saved} />;
  if (s.liquidBalance == null && s.positions.length === 0 && assets.length === 0 && loans.length === 0) {
    return <><EmptyState title="Patrimoine à compléter" action={<div className="flex gap-2"><Button variant="primary" onClick={() => setAdding({ type: "choose" })}>Ajouter</Button><Link href="/input" className={buttonClass("secondary")}>Saisie</Link></div>} />{drawer}</>;
  }

  const total = lines.reduce((a, l) => a + (l.value ?? 0), 0) + s.unvestedIncluded; const debts = lines.reduce((a, l) => a + l.debt, 0);
  const max = Math.max(1, ...lines.map((l) => Math.max(l.value ?? 0, l.debt)));
  const row = (l: WealthLine, was: number | undefined) => <Row key={l.key} l={l} max={max} move={l.value != null && was != null ? l.value - l.debt - was : null}
    onAddAsset={l.kind === "loan" && !locked ? () => setAdding({ type: "asset", loan: loans.find((x) => x.id === l.loanIds[0]) }) : undefined} />;
  const shown = evolution.slice(span === "1" ? -13 : -61);
  const mv = s.marketValueInfo;
  const status = [
    ...(s.liquidBalance == null ? [{ text: "Comptes à compléter", href: "/input" }] : []),
    ...(s.pricesReady && mv.unpriced.length ? [{ text: `Cours à compléter : ${mv.unpriced.join(", ")}`, href: "/patrimoine/investissements" }] : []),
    ...(s.pricesReady && mv.stale.length ? [{ text: `Cours à mettre à jour : ${mv.stale.join(", ")}`, href: "/patrimoine/investissements" }] : []),
    ...(mv.excluded.length ? [{ text: `Taux de change manquant : ${mv.excluded.join(", ")}` }] : []),
  ];
  const closed = assets.filter((a) => a.closedAt);
  // Achetés ou empruntés après la date du total : visibles tout de suite, comptés dès le prochain solde de fin de mois
  const asOf = s.wealthAsOf as Date;
  const later = [...assets.filter((a) => !a.closedAt && !a.sharedFrom && !ownedAt(a, asOf)).map((a) => ({ id: a.id, name: a.name, date: a.startDate, href: `/patrimoine/actifs/${a.id}`, value: a.amountInvested * (a.ownershipPct ?? 100) / 100, currency: a.currency })),
    ...loans.filter((l) => !startedBy(l, asOf)).map((l) => ({ id: l.id, name: l.name, date: l.startDate, href: `/patrimoine/prets/${l.id}`, value: -l.amount, currency: "EUR" }))];

  return (
    <div className="rise space-y-9">
      <PageHeader title="Patrimoine">{!locked && <Button variant="primary" onClick={() => setAdding({ type: "choose" })}>Ajouter</Button>}</PageHeader>
      <Statement label={`Patrimoine net${s.liquidBalance != null ? ` au ${formatDate(s.wealthAsOf)}` : ""}`} value={s.totalWealth}
        explain={move ? <><Signed value={move.net} /> depuis fin {MONTH_SHORT[move.from.month - 1]}{move.from.year !== move.to.year ? ` ${move.from.year}` : ""}</> : undefined}
        aside={[{ label: "Actifs", value: total }, { label: "Dettes", value: debts }]} status={status}>
        {shown.filter((p) => p.total != null).length > 1 && <div className="mt-6">
          <AssetsDebtsChart title="Actifs et dettes" mark={mark} actions={evolution.length > 13 ? <Segmented label="Période" items={SPANS} value={span} onChange={setSpan} /> : undefined} points={shown.map((p) => ({ label: `${MONTH_SHORT[p.month - 1]} ${String(p.year).slice(2)}`, assets: p.total == null ? null : p.total + (p.debts ?? 0), debts: p.total == null ? null : p.debts, status: p.status }))} />
        </div>}
      </Statement>

      {move && <Movers label="Ce qui a bougé" saved={move.saved} revalued={move.revalued} repaid={move.repaid} pooled={move.pooled} />}

      <section aria-labelledby="h-own">
        <h2 id="h-own" className={groups ? "sr-only" : "text-h2 text-ink pb-3"}>{members ? "Actifs et dettes" : "Ce que je possède"}</h2>
        {debts > 0 && <p className="own-legend" aria-hidden="true"><span className="is-own">{members ? "Acquis" : "À moi"}</span><span className="is-owed">À rembourser</span></p>}
        {groups?.map((g) => (
          <section key={g.owner ?? "both"} aria-label={g.name} className="owner-group" data-ring={ring(g.owner)}>
            <h3 className="owner-head"><Rings kind={ring(g.owner)} size={22} /><span>{g.name}</span><strong><Amount value={g.net} digits={0} /></strong></h3>
            <ul className="own-list">{g.lines.map((l) => row(l, groupsBefore.get(`${g.owner}|${l.key}`)))}</ul>
          </section>
        ))}
        <ul className="own-list">
          {!groups && lines.map((l) => row(l, before.get(l.key)))}
          {s.unvestedIncluded > 0 && <li className="own-row"><Link href="/patrimoine/actions-employeur" className="own-name">Actions non acquises</Link><span className="own-bar" /><span className="own-move" /><span className="own-value"><Amount value={s.unvestedIncluded} digits={0} /></span></li>}
        </ul>
        {later.length > 0 && <>
          <h3 className="text-small text-muted pt-6 pb-1">Après le {formatDate(asOf)}</h3>
          <ul className="own-list">{later.map((x) => <li key={x.id} className="own-row is-plain"><span className="own-name"><Link href={x.href} className="own-link">{x.name}</Link><small>{formatDate(x.date)}</small></span><span className="own-value">{x.value < 0 && "−"}<Amount value={Math.abs(x.value)} digits={0} currency={x.currency} /></span></li>)}</ul>
        </>}
        {closed.length > 0 && (
          <details className="mt-4"><summary className="cursor-pointer text-small text-muted">Vendus · {closed.length}</summary>
            <ul className="own-list mt-2">{closed.map((a) => <li key={a.id} className="own-row is-closed"><Link href={`/patrimoine/actifs/${a.id}`} className="own-name">{a.name}<small>{formatDate(a.closedAt!)}</small></Link><span className="own-bar" /><span className="own-move" /><span className="own-value">{a.closedAmount == null ? "—" : <Amount value={a.closedAmount} digits={0} currency={a.currency} />}</span></li>)}</ul>
          </details>
        )}
      </section>

      <HouseholdWealth myWealth={s.netWorthCost} refDate={s.referenceDate as Date} />
      {drawer}
    </div>
  );
}

function Row({ l, max, move, onAddAsset }: { l: WealthLine; max: number; move: number | null; onAddAsset?: () => void }) {
  const own = Math.max((l.value ?? 0) - l.debt, 0), owed = l.debt;
  return (
    <li className="own-row">
      <span className="own-name">
        <Link href={l.href} className="own-link">{l.label}</Link>
        {l.kind !== "loan" && l.debt > 0 && l.value != null && <small><Acquired /> <Amount value={l.value - l.debt} digits={0} /></small>}
        {onAddAsset && <button type="button" onClick={onAddAsset}>Ajouter le bien</button>}
      </span>
      <span className="own-bar" aria-hidden="true"><span className="is-own" style={{ width: `${(own / max) * 100}%` }} /><span className="is-owed" style={{ width: `${(owed / max) * 100}%` }} /></span>
      <span className="own-move">{move != null && Math.abs(move) >= 0.5 && <Signed value={move} />}</span>
      <span className="own-value">{l.incomplete && l.value == null ? <span className="text-warning text-small font-normal">à compléter</span> : l.kind === "loan" ? <>−<Amount value={l.debt} digits={0} /></> : <Amount value={l.value ?? 0} digits={0} />}</span>
    </li>
  );
}

const Acquired = () => <>{useCouple().members ? "Acquis" : "À moi"}</>;

const TILES: { label: string; add: Adding | string }[] = [
  { label: ASSET_KIND_LABEL.real_estate, add: { type: "asset", kind: "real_estate" } }, { label: ASSET_KIND_LABEL.vehicle, add: { type: "asset", kind: "vehicle" } },
  { label: "Placement", add: "/patrimoine/investissements?vue=operations&nouveau=1" }, { label: "Compte", add: "/patrimoine/comptes" },
  { label: ASSET_KIND_LABEL.private_loan, add: { type: "asset", kind: "private_loan" } }, { label: ASSET_KIND_LABEL.company, add: { type: "asset", kind: "company" } },
  { label: "Autre actif", add: { type: "asset", kind: "other" } }, { label: "Prêt à rembourser", add: { type: "loan" } },
];
function AddDrawer({ adding, setAdding, loans, assets, onSaved }: { adding: Adding; setAdding: (a: Adding | null) => void; loans: Loan[]; assets: Asset[]; onSaved: (href: string) => void }) {
  const close = () => setAdding(null);
  if (adding.type === "asset") return <AssetForm kind={adding.kind} loan={adding.loan} loans={loans} onClose={close} onSaved={(id) => onSaved(`/patrimoine/actifs/${id}`)} />;
  if (adding.type === "loan") return <LoanForm assets={assets} onClose={close} onSaved={(id) => onSaved(`/patrimoine/prets/${id}`)} />;
  return (
    <Drawer open title="Ajouter" onClose={close}>
      <div className="grid grid-cols-2 gap-3">
        {TILES.map((t) => typeof t.add === "string" ? <Link key={t.label} href={t.add} className="add-tile">{t.label}</Link>
          : <button key={t.label} type="button" className="add-tile" onClick={() => setAdding(t.add as Adding)}>{t.label}</button>)}
      </div>
    </Drawer>
  );
}
