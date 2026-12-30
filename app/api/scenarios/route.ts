import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { scenarioParamsSchema } from "@/lib/schemas/scenarioSchema";
import { requireUser } from "@/lib/server/api";
import { readFailed, safeGet, safeRoute } from "@/lib/server/readError";

async function getHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    const list = await prisma.scenario.findMany({ where: { userId: auth.userId }, orderBy: { updatedAt: "desc" } });
    return NextResponse.json(list);
  } catch (err) {
    return readFailed("/api/scenarios", err, "Lecture des scénarios impossible.");
  }
}

async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const parsed = z.object({ name: z.string().min(1).max(60), params: scenarioParamsSchema }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { userId } = auth;
  if ((await prisma.scenario.count({ where: { userId } })) >= 20) return NextResponse.json({ error: "20 scénarios maximum." }, { status: 400 });
  const created = await prisma.scenario.create({ data: { userId, name: parsed.data.name, params: parsed.data.params } });
  return NextResponse.json(created, { status: 201 });
}
export const POST = safeRoute("/api/scenarios POST", postHandler);
export const GET = safeGet("/api/scenarios", getHandler);
