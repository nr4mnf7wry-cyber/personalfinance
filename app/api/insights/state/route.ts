import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { readFailed, safeGet, safeRoute } from "@/lib/server/readError";

async function getHandler() {
  const auth = await requireUser({ anyView: true }); if (auth instanceof NextResponse) return auth;
  try {
    const rows = await prisma.insightState.findMany({ where: { userId: auth.userId } });
    return NextResponse.json(rows.map((r: any) => ({ ruleKey: r.ruleKey, subjectKey: r.subjectKey, status: r.status, snoozedUntil: r.snoozedUntil ? r.snoozedUntil.toISOString() : null })));
  } catch (err) {
    return readFailed("/api/insights/state", err, "Lecture de l'état des alertes impossible.");
  }
}

const schema = z.object({ ruleKey: z.string().max(40), subjectKey: z.string().max(300), action: z.enum(["dismiss", "snooze", "reset"]), days: z.number().int().min(1).max(90).optional() });

async function postHandler(req: Request) {
  const auth = await requireUser({ anyView: true }); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;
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
export const POST = safeRoute("/api/insights/state POST", postHandler);
export const GET = safeGet("/api/insights/state", getHandler);
