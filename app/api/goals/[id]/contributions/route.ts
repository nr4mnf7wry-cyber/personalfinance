import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeRoute } from "@/lib/server/readError";

const schema = z.object({ year: z.number().int().min(2000).max(2100), month: z.number().int().min(1).max(12), amount: z.number().finite(), source: z.enum(["plan", "manual"]).default("manual") });

// POST → ajoute un montant mis de côté ; DELETE ?cid= → le retire
async function postHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const g = await prisma.goal.findUnique({ where: { id: params.id } });
  if (!g || g.userId !== auth.userId) return NextResponse.json({ error: "Objectif introuvable" }, { status: 404 });
  const p = schema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  return NextResponse.json(await prisma.goalContribution.create({ data: { goalId: g.id, ...p.data } }));
}
async function deleteHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const g = await prisma.goal.findUnique({ where: { id: params.id } });
  if (!g || g.userId !== auth.userId) return NextResponse.json({ error: "Objectif introuvable" }, { status: 404 });
  const cid = new URL(req.url).searchParams.get("cid") ?? "";
  await prisma.goalContribution.deleteMany({ where: { id: cid, goalId: g.id } });
  return NextResponse.json({ ok: true });
}
export const POST = safeRoute("/api/goals/[id]/contributions POST", postHandler);
export const DELETE = safeRoute("/api/goals/[id]/contributions DELETE", deleteHandler);
