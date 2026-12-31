import { NextResponse } from "next/server";
import { suggestPairs, type Dataset, type Row } from "@/lib/couple/dataset";
import { assetValueAt } from "@/lib/finance/assets";
import { debtRemaining } from "@/lib/finance/metrics";
import { prismaBase } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { pendingMerge } from "@/lib/server/coupleAccess";
import { readDataset } from "@/lib/server/coupleStore";
import { safeGet } from "@/lib/server/readError";

export const maxDuration = 60;
type Item = { id: string; kind: "asset" | "loan" | "account" | "goal"; name: string; value: number | null; currency: string; owner: string; pct: number | null };

/** Dernier montant connu d'une charge (null si jamais saisie). */
const lastCost = (d: Dataset, name: string) => [...d.entries].filter((e) => e.group !== "revenus" && e.category === name).sort((x, y) => y.year * 12 + y.month - x.year * 12 - x.month)[0]?.amount ?? null;
function items(d: Dataset, owner: string): Item[] {
  const now = new Date(); const j = (r: Row) => JSON.parse(JSON.stringify(r)); // dates en texte, comme côté client
  const last = [...d.balances].filter((b) => b.accountBalances).sort((x, y) => y.year * 12 + y.month - x.year * 12 - x.month);
  return [
    ...d.assets.filter((a) => !a.closedAt).map((a): Item => ({ id: a.id, kind: "asset", name: a.name, value: assetValueAt(j(a), now), currency: a.currency, owner, pct: a.ownershipPct ?? 100 })),
    ...d.debts.map((l): Item => ({ id: l.id, kind: "loan", name: l.name, value: Math.round(debtRemaining([j(l)], now)), currency: "EUR", owner, pct: null })).filter((l) => l.value !== 0),
    ...d.accounts.map((a): Item => ({ id: a.id, kind: "account", name: a.name, value: last.find((b) => b.accountBalances[a.id] != null)?.accountBalances[a.id] ?? null, currency: "EUR", owner, pct: null })),
    ...d.goals.filter((g) => !g.archived && g.status !== "closed").map((g): Item => ({ id: g.id, kind: "goal", name: g.name, value: g.targetMode === "calculated" ? null : g.targetAmount, currency: "EUR", owner, pct: null })),
  ];
}

// GET /api/couple/preview → ce qui sera réuni : doublons possibles et propriétaire de chaque ligne (rien n'est écrit)
async function getHandler() {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  const m = await pendingMerge(auth.userId); if (m instanceof NextResponse) return m;
  const A = await readDataset(prismaBase, m.sources[0]), B = await readDataset(prismaBase, m.sources[1]);
  const list = [...items(A, m.members[0].id), ...items(B, m.members[1].id)];
  const pairs = suggestPairs(A, B).map((p) => p.kind === "cost" ? { ...p, va: lastCost(A, p.a), vb: lastCost(B, p.b) } : p).filter((p) => p.kind === "cost" || (list.some((i) => i.id === p.a) && list.some((i) => i.id === p.b)));
  return NextResponse.json({ people: m.people, members: m.members, items: list, pairs, from: m.from });
}
export const GET = safeGet("/api/couple/preview", getHandler);
