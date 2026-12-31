import { NextResponse } from "next/server";
import { z } from "zod";
import { fixedCostFields } from "@/lib/calendar/schema";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeGet, safeRoute } from "@/lib/server/readError";

async function getHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  return NextResponse.json(await prisma.fixedCost.findMany({ where: { userId: auth.userId, archived: false }, orderBy: [{ dayOfMonth: "asc" }, { name: "asc" }] }));
}

// POST → crée une charge fixe (proposition confirmée, ou ajout manuel)
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = z.object(fixedCostFields).safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  if (p.data.debtId && !(await prisma.debt.findFirst({ where: { id: p.data.debtId, userId: auth.userId } }))) return NextResponse.json({ error: "Dette introuvable" }, { status: 404 });
  // Sa catégorie doit exister, sinon le paiement n'aurait pas de ligne dans la saisie (compte neuf)
  if (!(await prisma.category.findFirst({ where: { userId: auth.userId, group: "fixes", name: p.data.category }, select: { id: true } }))) await prisma.category.create({ data: { userId: auth.userId, group: "fixes", name: p.data.category } });
  return NextResponse.json(await prisma.fixedCost.create({ data: { userId: auth.userId, ...p.data, confirmed: p.data.confirmed ?? true } }));
}

export const GET = safeGet("/api/fixed-costs", getHandler);
export const POST = safeRoute("/api/fixed-costs POST", postHandler);
