import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeGet } from "@/lib/server/readError";

const PAGE = 60;
// GET /api/couple/history?who=<membre>&before=<date> → modifications, les plus récentes d'abord
async function getHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  if (!auth.couple) return NextResponse.json({ rows: [], more: false });
  const q = new URL(req.url).searchParams; const who = q.get("who"), before = q.get("before"); const at = before ? new Date(before) : null;
  const rows = await prisma.changeLog.findMany({ where: { userId: auth.userId, ...(who && auth.couple.some((m) => m.id === who) ? { actorId: who, action: { not: "auto" } } : {}), ...(at && !Number.isNaN(+at) ? { at: { lt: at } } : {}) },
    orderBy: { at: "desc" }, take: PAGE + 1, select: { id: true, at: true, actorId: true, model: true, action: true, label: true, changes: true } });
  return NextResponse.json({ rows: rows.slice(0, PAGE), more: rows.length > PAGE });
}
export const GET = safeGet("/api/couple/history", getHandler);
