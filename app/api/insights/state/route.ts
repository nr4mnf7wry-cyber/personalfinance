import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const rows = await prisma.insightState.findMany({ where: { userId: (session.user as any).id } }).catch(() => []);
  return NextResponse.json(rows.map((r: any) => ({ ruleKey: r.ruleKey, subjectKey: r.subjectKey, status: r.status, snoozedUntil: r.snoozedUntil ? r.snoozedUntil.toISOString() : null })));
}

const schema = z.object({ ruleKey: z.string().max(40), subjectKey: z.string().max(300), action: z.enum(["dismiss", "snooze", "reset"]), days: z.number().int().min(1).max(90).optional() });

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const userId = (session.user as any).id;
  const p = schema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const { ruleKey, subjectKey, action, days } = p.data;
  const where = { userId_ruleKey_subjectKey: { userId, ruleKey, subjectKey } };
  if (action === "reset") { await prisma.insightState.deleteMany({ where: { userId, ruleKey, subjectKey } }); return NextResponse.json({ ok: true }); }
  const snoozedUntil = action === "snooze" ? new Date(Date.now() + (days ?? 7) * 86_400_000) : null;
  const status = action === "dismiss" ? "dismissed" : "snoozed";
  await prisma.insightState.upsert({ where, update: { status, snoozedUntil }, create: { userId, ruleKey, subjectKey, status, snoozedUntil } });
  return NextResponse.json({ ok: true });
}
