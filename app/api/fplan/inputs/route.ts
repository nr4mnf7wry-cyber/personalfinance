import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { readFailed, safeGet } from "@/lib/server/readError";

// Entrées du plan pluriannuel qui ne sont lues ailleurs que mois par mois (lecture seule, sans effet de bord —
// contrairement à /api/days qui enregistre les charges payées automatiquement) :
//  • days : lignes datées liées à une charge fixe ou à un projet (les autres sont déjà dans MonthEntry) ;
//  • planned : dépenses et rentrées prévues du planificateur.
// GET ?from=AAAA-MM&to=AAAA-MM (13 ans au plus).
const ym = (s: string | null) => { const m = /^(\d{4})-(\d{2})$/.exec(s ?? ""); if (!m) return null; const y = +m[1], mo = +m[2]; return y >= 2000 && y <= 2100 && mo >= 1 && mo <= 12 ? y * 12 + mo - 1 : null; };

async function getHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const q = new URL(req.url).searchParams;
  const from = ym(q.get("from")), to = ym(q.get("to"));
  if (from == null || to == null || to < from || to - from > 12 * 13) return NextResponse.json({ error: "Période invalide" }, { status: 400 });
  const range = (a: number, b: number) => ({ OR: Array.from({ length: Math.floor(b / 12) - Math.floor(a / 12) + 1 }, (_, i) => {
    const y = Math.floor(a / 12) + i; const lo = y === Math.floor(a / 12) ? (a % 12) + 1 : 1; const hi = y === Math.floor(b / 12) ? (b % 12) + 1 : 12;
    return { year: y, month: { gte: lo, lte: hi } };
  }) });
  try {
    const [days, planned] = await Promise.all([
      prisma.dayEntry.findMany({ where: { userId: auth.userId, AND: [range(from, to), { OR: [{ fixedCostId: { not: null } }, { projectId: { not: null } }] }] },
        select: { year: true, month: true, group: true, category: true, amount: true, fixedCostId: true, projectId: true } }),
      prisma.plannedItem.findMany({ where: { userId: auth.userId, ...range(from, to) },
        select: { year: true, month: true, group: true, category: true, amount: true, name: true, projectId: true, paidEntryId: true } }),
    ]);
    return NextResponse.json({ days, planned });
  } catch (err) {
    return readFailed("/api/fplan/inputs", err);
  }
}
export const GET = safeGet("/api/fplan/inputs", getHandler);
