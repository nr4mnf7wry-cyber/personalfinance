import { NextResponse } from "next/server";
import { plannedPatch } from "@/lib/planner/schema";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { recomputeLine } from "@/lib/server/days";
import { safeRoute } from "@/lib/server/readError";

async function ownPlanned(userId: string, id: string) { const p = await prisma.plannedItem.findUnique({ where: { id } }); return p && p.userId === userId ? p : null; }

// PATCH → déplacer (date ou « à planifier »), renommer, changer le montant. Déjà payée : la dépense réelle suit.
async function patchHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const it = await ownPlanned(auth.userId, params.id); if (!it) return NextResponse.json({ error: "Dépense prévue introuvable" }, { status: 404 });
  const p = plannedPatch.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const d = p.data; const prefix = `${it.year}-${String(it.month).padStart(2, "0")}`;
  if (d.date && !d.date.startsWith(prefix)) return NextResponse.json({ error: "La date doit être dans le mois" }, { status: 400 });
  const out = await prisma.$transaction(async (tx) => {
    const u = await tx.plannedItem.update({ where: { id: it.id }, data: d });
    if (it.paidEntryId && (d.amount != null || d.date)) {
      const e = await tx.dayEntry.findUnique({ where: { id: it.paidEntryId } });
      if (e && e.userId === auth.userId) {
        await tx.dayEntry.update({ where: { id: e.id }, data: { ...(d.amount != null ? { amount: d.amount } : {}), ...(d.date ? { date: d.date } : {}) } });
        await recomputeLine(tx, { userId: e.userId, year: e.year, month: e.month, group: e.group, category: e.category, subCategory: e.subCategory });
      }
    }
    return u;
  });
  return NextResponse.json(out);
}

// DELETE → supprime la dépense prévue (si elle a été payée, la dépense réelle reste : c'est un fait)
async function deleteHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const it = await ownPlanned(auth.userId, params.id); if (!it) return NextResponse.json({ error: "Dépense prévue introuvable" }, { status: 404 });
  await prisma.plannedItem.delete({ where: { id: it.id } });
  return NextResponse.json({ ok: true, deleted: it });
}
export const PATCH = safeRoute("/api/planned/[id] PATCH", patchHandler);
export const DELETE = safeRoute("/api/planned/[id] DELETE", deleteHandler);
