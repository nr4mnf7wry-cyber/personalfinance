"use client";
// Avant / après la mise en commun : revenus, dépenses et épargne par mois, patrimoine net. Même vue que le menu (à deux ou
// un prénom). Aucun calcul propre : mois de useWealthSnapshot, moyennes de lib/couple/compare.
import Link from "next/link";
import { useMemo } from "react";
import { useCommonMark } from "@/components/couple/CommonMark";
import { Rings, useRing } from "@/components/couple/Rings";
import Amount from "@/components/ui/Amount";
import { buttonClass } from "@/components/ui/Button";
import PageHeader from "@/components/ui/PageHeader";
import Signed from "@/components/ui/Signed";
import Statement from "@/components/ui/Statement";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/ui/States";
import AssetsDebtsChart from "@/components/wealth/AssetsDebtsChart";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { useCouple } from "@/lib/couple/client";
import { beforeAfter, type Side } from "@/lib/couple/compare";
import { openingDay, prevYm, ymKey, ymLabel } from "@/lib/couple/period";
import { localToday } from "@/lib/dates";
import { netWorthOfMonth } from "@/lib/finance/wealth";
import { withPastShares } from "@/lib/finance/wealthLines";
import { formatDate, num } from "@/lib/format";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

const short = (ym: string) => `${MONTH_SHORT[Number(ym.slice(5)) - 1]} ${ym.slice(2, 4)}`;
const span = (s: Side) => (s.first === s.last ? short(s.first) : `${short(s.first)} – ${short(s.last)}`);
type Entry = { year: number; month: number; group: string; category: string; amount: number; pastShare?: Record<string, number> | null };

export default function BeforeAfterPage() {
  const s = useWealthSnapshot(); const { members, view, from } = useCouple(); const ring = useRing(); const mark = useCommonMark("flow");
  const current = localToday().slice(0, 7);
  const ownerOf = useMemo(() => new Map((s.categories as { group: string; name: string; ownerId?: string | null }[]).filter((x) => x.group === "revenus").map((x) => [x.name, x.ownerId ?? null])), [s.categories]);
  const c = useMemo(() => {
    if (!from || s.loading) return null;
    // À deux, avant : seulement les mois que les deux ont saisis (sinon la moyenne mélange un et deux comptes)
    const seen = new Map<string, Set<string>>(); const add = (ym: string, id: string) => seen.set(ym, (seen.get(ym) ?? new Set()).add(id));
    if (members && !view) for (const e of s.entriesAll as Entry[]) { const ym = ymKey(e); if (e.group === "revenus") { const o = ownerOf.get(e.category); if (o) add(ym, o); } else for (const m of members) if (!e.pastShare || (e.pastShare[m.id] ?? 0) > 0) add(ym, m.id); }
    return beforeAfter(s.monthTotals, from, current, 12, members && !view ? (ym) => (seen.get(ym)?.size ?? 0) === members.length : undefined);
  }, [from, s.loading, s.monthTotals, s.entriesAll, current, members, view, ownerOf]);
  // Revenus de chacun, sur les mêmes mois (à deux seulement)
  const people = useMemo(() => {
    if (!c || !members || view || !from) return [];
    const months = new Set(c.shown.map(ymKey));
    const of = (id: string, side: Side | null) => side && (s.entriesAll as Entry[]).filter((e) => e.group === "revenus" && ownerOf.get(e.category) === id && months.has(ymKey(e)) && ymKey(e) >= side.first && ymKey(e) <= side.last && (ymKey(e) < from) === (side.first < from)).reduce((a, e) => a + e.amount, 0) / side.months;
    return members.map((m) => ({ ...m, before: of(m.id, c.before), after: of(m.id, c.after) }));
  }, [c, members, view, from, ownerOf, s.entriesAll]);
  // Patrimoine de la veille au soir, avec les parts d'avant
  const start = useMemo(() => { if (!from || s.loading) return null; const [year, month] = prevYm(from).split("-").map(Number); return netWorthOfMonth(withPastShares(s.wealthData, { year, month }), "market", year, month).value; }, [from, s.loading, s.wealthData]);

  const back = { href: "/dashboard", label: "Vue d'ensemble" };
  if (!from || !c) return s.error ? <ErrorState message={s.error} onRetry={s.refresh} /> : s.loading && members ? <PageSkeleton rows={6} /> : <><PageHeader title="Avant / après" back={back} /><EmptyState title="Aucun compte à deux" action={<Link href="/parametres/foyer" className={buttonClass("primary")}>Compte à deux</Link>} /></>;
  const { before: b, after: a } = c; const day = new Date(`${openingDay(from)}T12:00:00`); const wealthNow = s.liquidBalance != null && ymKey({ year: (s.wealthAsOf as Date).getFullYear(), month: (s.wealthAsOf as Date).getMonth() + 1 }) >= from ? s.totalWealth : null;
  const row = (label: React.ReactNode, x: number | null | undefined, y: number | null | undefined, o: { sub?: boolean; strong?: boolean; pct?: boolean } = {}) => {
    const show = (v: number | null | undefined) => (v == null ? "—" : o.pct ? `${num(v * 100, 0)} %` : <Amount value={v} digits={0} />);
    return <tr className={o.strong ? "is-total" : ""}><th scope="row" className={o.sub ? "is-sub" : ""}>{label}</th><td>{show(x)}</td><td>{show(y)}</td><td>{x == null || y == null ? "—" : o.pct ? `${y - x >= 0 ? "+" : "−"}${num(Math.abs(y - x) * 100, 0)} pt` : <Signed value={y - x} neutral />}</td></tr>;
  };
  return (
    <div className="rise space-y-9">
      <PageHeader title="Avant / après" back={back} />
      <Statement label={a ? `Épargne par mois depuis ${ymLabel(from)}` : `Épargne par mois avant ${ymLabel(from)}`} value={a ? a.savings : b?.savings ?? null} unknown="À compléter"
        explain={a?.savings != null && b?.savings != null ? <><Signed value={a.savings - b.savings} /> face à avant</> : undefined}
        aside={a ? [{ label: "Avant", value: b?.savings ?? null }] : undefined}
        status={a ? undefined : [{ text: from >= current ? `Premier mois à deux : ${ymLabel(from)}, encore en cours` : `Saisie à compléter depuis ${ymLabel(from)}`, tone: from >= current ? "muted" : "warning" }]}>
        {c.shown.length > 1 && <div className="mt-6"><AssetsDebtsChart title="Revenus et dépenses par mois" names={["Revenus", "Dépenses"]} mark={mark} points={c.shown.map((m) => ({ label: short(ymKey(m)), assets: m.revenus, debts: m.fixes + m.variables }))} /></div>}
      </Statement>
      <div className="overflow-x-auto"><table className="compare">
        <thead><tr><th scope="col"><span className="sr-only">Par mois</span></th>{([["Avant", b], ["Après", a]] as const).map(([t, x]) => <th key={t} scope="col">{t}{x ? <><small>{span(x)}</small><small>{x.months} mois</small></> : <small>—</small>}</th>)}<th scope="col">Écart</th></tr></thead>
        <tbody>
          {row("Revenus", b?.revenus, a?.revenus, { strong: true })}
          {people.map((p) => <Fragmented key={p.id}>{row(<span className="inline-flex items-center gap-2"><Rings kind={ring(p.id)} size={14} />{p.name}</span>, p.before, p.after, { sub: true })}</Fragmented>)}
          {row("Charges fixes", b?.fixes, a?.fixes)}
          {row("Dépenses variables", b?.variables, a?.variables)}
          {row("Épargne", b?.savings, a?.savings, { strong: true })}
          {row("Taux d'épargne", b?.rate, a?.rate, { pct: true })}
        </tbody>
        <tbody>
          <tr className="is-dates"><th scope="row" /><td>{formatDate(day)}</td><td>{wealthNow == null ? "" : formatDate(s.wealthAsOf)}</td><td /></tr>
          {row("Patrimoine net", start, wealthNow, { strong: true })}
        </tbody>
      </table></div>
    </div>
  );
}
const Fragmented = ({ children }: { children: React.ReactNode }) => <>{children}</>;
