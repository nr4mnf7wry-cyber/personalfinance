// Compte à deux : le patrimoine rangé par propriétaire (au couple, puis chacun). Mêmes lignes et mêmes règles que
// lib/finance/wealthLines, appliquées à ce qui appartient à chacun ; la somme des groupes = le patrimoine à deux.
import type { Member, Owner } from "@/lib/couple/names";
import type { WealthData } from "@/lib/finance/wealth";
import { wealthLinesAt, type WealthLine } from "@/lib/finance/wealthLines";
import { r2 } from "@/lib/num";

type Owned = { ownerId?: Owner };
export type OwnerGroup = { owner: Owner; name: string; lines: WealthLine[]; net: number };
type BalanceRow = { endBalance: number | null; accountBalances?: Record<string, number> | null } | null | undefined;

/** Solde par propriétaire d'une fin de mois ; null si le détail par compte ne couvre pas le total. */
export function cashByOwner(b: BalanceRow, accounts: ({ id: string } & Owned)[]): Map<Owner, number> | null {
  const ab = Object.entries(b?.accountBalances ?? {}); if (!b || !ab.length) return null;
  if (b.endBalance != null && Math.abs(ab.reduce((s, [, v]) => s + v, 0) - b.endBalance) >= 0.01) return null;
  const out = new Map<Owner, number>();
  for (const [id, v] of ab) { const o = id.startsWith("legacy:") ? id.slice(7) : accounts.find((a) => a.id === id)?.ownerId ?? null; out.set(o, r2((out.get(o) ?? 0) + v)); }
  return out;
}

export function linesByOwner(d: WealthData, at: Date, liquid: number | null, balance: BalanceRow, accounts: ({ id: string } & Owned)[], members: Member[], employerIds: Set<string>): OwnerGroup[] {
  const cash = cashByOwner(balance, accounts);
  const groups: { owner: Owner; name: string }[] = [{ owner: null, name: "À nous deux" }, ...members.map((m) => ({ owner: m.id as Owner, name: m.name }))];
  const known = new Set(members.map((m) => m.id)); const of = (r: Owned): Owner => (r.ownerId && known.has(r.ownerId) ? r.ownerId : null);
  return groups.map(({ owner, name }) => {
    const mine = <T,>(rows: T[]) => rows.filter((r) => of(r as Owned) === owner);
    const c = cash ? cash.get(owner) ?? null : owner == null ? liquid : null;
    const lines = wealthLinesAt({ ...d, transactions: mine(d.transactions), privateInvestments: mine(d.privateInvestments), debts: mine(d.debts) } as WealthData, at, c, employerIds)
      // Comptes sans solde connu : une seule ligne « à compléter », au couple
      .filter((l) => l.key !== "cash" || c != null || (owner == null && liquid == null));
    return { owner, name, lines, net: r2(lines.reduce((s, l) => s + (l.value ?? 0) - l.debt, 0)) };
  }).filter((g) => g.lines.length);
}
