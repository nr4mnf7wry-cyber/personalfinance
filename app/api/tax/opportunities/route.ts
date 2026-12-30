import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeGet, safeRoute } from "@/lib/server/readError";
import { yearOf } from "@/lib/server/taxAuth";

// Statut choisi par l'utilisateur pour une opportunité (fait / ignoré). Aucun montant stocké.
async function getHandler(req: Request) {
  const u = await requireUser({ personal: true }); if (u instanceof NextResponse) return u;
  const year = yearOf(new URL(req.url).searchParams.get("annee"));
  if (!year) return NextResponse.json({ error: "Année invalide" }, { status: 400 });
  const rows = await prisma.taxOpportunityState.findMany({ where: { userId: u.userId, incomeYear: year } });
  return NextResponse.json(Object.fromEntries(rows.map((r) => [r.key, r.status])));
}
const body = z.object({ incomeYear: z.number().int(), key: z.string().max(40), status: z.enum(["done", "ignored"]).nullable() });
async function putHandler(req: Request) {
  const u = await requireUser({ personal: true }); if (u instanceof NextResponse) return u;
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const where = { userId_incomeYear_key: { userId: u.userId, incomeYear: p.data.incomeYear, key: p.data.key } };
  if (p.data.status == null) await prisma.taxOpportunityState.deleteMany({ where: { userId: u.userId, incomeYear: p.data.incomeYear, key: p.data.key } });
  else await prisma.taxOpportunityState.upsert({ where, update: { status: p.data.status }, create: { userId: u.userId, incomeYear: p.data.incomeYear, key: p.data.key, status: p.data.status } });
  return NextResponse.json({ ok: true });
}

export const GET = safeGet("/api/tax/opportunities", getHandler);
export const PUT = safeRoute("/api/tax/opportunities PUT", putHandler);
