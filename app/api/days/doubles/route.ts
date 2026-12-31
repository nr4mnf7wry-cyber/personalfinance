import { NextResponse } from "next/server";
import { z } from "zod";
import { doubledFixedCosts } from "@/lib/calendar/consistency";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { recomputeLine } from "@/lib/server/days";
import { safeGet, safeRoute } from "@/lib/server/readError";

const read = async (userId: string, where: { year?: number; month?: number; category?: string } = {}) => doubledFixedCosts(
  await prisma.monthEntry.findMany({ where: { userId, group: "fixes", subCategory: "", undated: { gt: 0 }, ...where } }),
  await prisma.dayEntry.findMany({ where: { userId, group: "fixes", subCategory: "", fixedCostId: { not: null }, ...where } }),
  await prisma.fixedCost.findMany({ where: { userId, archived: false, ...(where.category ? { category: where.category } : {}) } }) as any);

// GET /api/days/doubles → charges fixes à la fois dans le total du mois et payées dans le calendrier (rien n'est modifié)
async function getHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  return NextResponse.json(auth.view ? [] : await read(auth.userId)); // vue d'un prénom : consultation
}

const schema = z.object({ year: z.number().int(), month: z.number().int().min(1).max(12), category: z.string().min(1).max(200) });
// POST → retire le montant sans date en double : le paiement daté reste, l'autre part de la catégorie aussi
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = schema.safeParse(await req.json().catch(() => null)); if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  if (!(await read(auth.userId, p.data)).length) return NextResponse.json({ error: "Plus rien à corriger ici" }, { status: 409 });
  const key = { userId: auth.userId, ...p.data, group: "fixes", subCategory: "" };
  await prisma.$transaction(async (tx) => { await tx.monthEntry.update({ where: { userId_year_month_group_category_subCategory: key }, data: { undated: 0 } }); await recomputeLine(tx, key); });
  return NextResponse.json({ ok: true });
}
export const GET = safeGet("/api/days/doubles", getHandler);
export const POST = safeRoute("/api/days/doubles POST", postHandler);
