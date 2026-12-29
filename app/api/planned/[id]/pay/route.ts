import { NextResponse } from "next/server";
import { localToday } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { recomputeLine } from "@/lib/server/days";
import { safeRoute } from "@/lib/server/readError";

async function own(userId: string, id: string) { const p = await prisma.plannedItem.findUnique({ where: { id } }); return p && p.userId === userId ? p : null; }
const today = () => localToday(); // jour à Bruxelles (pas UTC)

// POST → payée : crée la dépense réelle (DayEntry) à sa date (ou aujourd'hui si elle n'en a pas) et la relie
async function postHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const it = await own(auth.userId, params.id); if (!it) return NextResponse.json({ error: "Dépense prévue introuvable" }, { status: 404 });
  if (it.paidEntryId) return NextResponse.json({ error: "Déjà payée" }, { status: 409 });
  const prefix = `${it.year}-${String(it.month).padStart(2, "0")}`;
  const date = it.date ?? (today().startsWith(prefix) ? today() : `${prefix}-01`);
  const out = await prisma.$transaction(async (tx) => {
    const e = await tx.dayEntry.create({ data: { userId: auth.userId, date, year: it.year, month: it.month, group: it.group, category: it.category, subCategory: "", amount: it.amount,
      note: it.name !== it.category ? it.name : null, projectId: it.projectId ?? null } });
    await recomputeLine(tx, { userId: auth.userId, year: it.year, month: it.month, group: it.group, category: it.category, subCategory: "" });
    const u = await tx.plannedItem.update({ where: { id: it.id }, data: { paidEntryId: e.id, ...(it.date ? {} : { date }) } });
    return { item: u, entry: e };
  });
  return NextResponse.json(out);
}

// DELETE → annule le paiement : la dépense réelle créée par le paiement est retirée
async function deleteHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const it = await own(auth.userId, params.id); if (!it) return NextResponse.json({ error: "Dépense prévue introuvable" }, { status: 404 });
  if (!it.paidEntryId) return NextResponse.json({ ok: true });
  await prisma.$transaction(async (tx) => {
    const e = await tx.dayEntry.findUnique({ where: { id: it.paidEntryId! } });
    if (e && e.userId === auth.userId) {
      await tx.dayEntry.delete({ where: { id: e.id } });
      await recomputeLine(tx, { userId: e.userId, year: e.year, month: e.month, group: e.group, category: e.category, subCategory: e.subCategory });
    }
    await tx.plannedItem.update({ where: { id: it.id }, data: { paidEntryId: null } });
  });
  return NextResponse.json({ ok: true });
}
export const POST = safeRoute("/api/planned/[id]/pay POST", postHandler);
export const DELETE = safeRoute("/api/planned/[id]/pay DELETE", deleteHandler);
