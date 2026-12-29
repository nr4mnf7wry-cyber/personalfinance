import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { recomputeLine } from "@/lib/server/days";
import { foreignIdProblem } from "@/lib/server/ownership";
import { safeRoute } from "@/lib/server/readError";

const patch = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), category: z.string().min(1).max(120).optional(), amount: z.number().finite().positive().optional(),
  note: z.string().max(200).nullable().optional(), projectId: z.string().max(64).nullable().optional(), projectLineId: z.string().max(64).nullable().optional(), accountId: z.string().max(64).nullable().optional() });

async function own(userId: string, id: string) { const e = await prisma.dayEntry.findUnique({ where: { id } }); return e && e.userId === userId ? e : null; }
const keyOf = (e: { userId: string; year: number; month: number; group: string; category: string; subCategory: string }) => ({ userId: e.userId, year: e.year, month: e.month, group: e.group, category: e.category, subCategory: e.subCategory });

async function patchHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const e = await own(auth.userId, params.id); if (!e) return NextResponse.json({ error: "Ligne introuvable" }, { status: 404 });
  const p = patch.safeParse(await req.json().catch(() => null)); if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const d = p.data; const [y, m] = (d.date ?? e.date).split("-").map(Number);
  const foreign = await foreignIdProblem(auth.userId, { projectId: d.projectId, projectLineId: d.projectLineId ? d.projectLineId : null, accountId: d.accountId });
  if (foreign) return NextResponse.json({ error: foreign }, { status: 404 });
  const out = await prisma.$transaction(async (tx) => {
    const u = await tx.dayEntry.update({ where: { id: e.id }, data: { ...d, year: y, month: m, ...(d.projectId === null ? { projectLineId: null } : {}) } });
    await recomputeLine(tx, keyOf(e));
    if (u.category !== e.category || u.year !== e.year || u.month !== e.month) await recomputeLine(tx, keyOf(u));
    return u;
  });
  return NextResponse.json(out);
}

async function deleteHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const e = await own(auth.userId, params.id); if (!e) return NextResponse.json({ error: "Ligne introuvable" }, { status: 404 });
  await prisma.$transaction(async (tx) => { await tx.dayEntry.delete({ where: { id: e.id } }); await recomputeLine(tx, keyOf(e)); });
  return NextResponse.json({ ok: true, deleted: e });
}
export const PATCH = safeRoute("/api/days/[id] PATCH", patchHandler);
export const DELETE = safeRoute("/api/days/[id] DELETE", deleteHandler);
