import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { scenarioParamsSchema } from "@/lib/scenarioSchema";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const list = await prisma.scenario.findMany({ where: { userId: (session.user as any).id }, orderBy: { updatedAt: "desc" } }).catch(() => []);
  return NextResponse.json(list);
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const parsed = z.object({ name: z.string().min(1).max(60), params: scenarioParamsSchema }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const userId = (session.user as any).id;
  if ((await prisma.scenario.count({ where: { userId } })) >= 20) return NextResponse.json({ error: "20 scénarios maximum." }, { status: 400 });
  const created = await prisma.scenario.create({ data: { userId, name: parsed.data.name, params: parsed.data.params } });
  return NextResponse.json(created, { status: 201 });
}
