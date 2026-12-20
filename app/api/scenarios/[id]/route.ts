import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { scenarioParamsSchema } from "@/lib/scenarioSchema";

async function own(id: string, userId: string) {
  const s = await prisma.scenario.findUnique({ where: { id } });
  return s && s.userId === userId ? s : null;
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!(await own(params.id, (session.user as any).id))) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const parsed = z.object({ name: z.string().min(1).max(60).optional(), params: scenarioParamsSchema.optional() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const u = await prisma.scenario.update({ where: { id: params.id }, data: parsed.data });
  return NextResponse.json(u);
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!(await own(params.id, (session.user as any).id))) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  await prisma.scenario.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
