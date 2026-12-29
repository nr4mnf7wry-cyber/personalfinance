import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { scenarioParamsSchema } from "@/lib/schemas/scenarioSchema";
import { requireUser } from "@/lib/server/api";
import { safeRoute } from "@/lib/server/readError";

async function own(id: string, userId: string) {
  const s = await prisma.scenario.findUnique({ where: { id } });
  return s && s.userId === userId ? s : null;
}

async function patchHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  if (!(await own(params.id, auth.userId))) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const parsed = z.object({ name: z.string().min(1).max(60).optional(), params: scenarioParamsSchema.optional() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const u = await prisma.scenario.update({ where: { id: params.id }, data: parsed.data });
  return NextResponse.json(u);
}

async function deleteHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  if (!(await own(params.id, auth.userId))) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  await prisma.scenario.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
export const PATCH = safeRoute("/api/scenarios/[id] PATCH", patchHandler);
export const DELETE = safeRoute("/api/scenarios/[id] DELETE", deleteHandler);
