import { NextResponse } from "next/server";
import { projectSpending } from "@/lib/goals/current";
import { projectTracking } from "@/lib/goals/plan";
import { goalPatchSchema, goalData, targetAmountError } from "@/lib/goals/schema";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { ownerData, ownerInput } from "@/lib/server/owner";
import { foreignIdProblem } from "@/lib/server/ownership";
import { safeRoute } from "@/lib/server/readError";

async function own(userId: string, id: string) {
  const g = await prisma.goal.findUnique({ where: { id }, include: { lines: true, contributions: true } });
  return g && g.userId === userId ? g : null;
}

async function patchHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const existing = await own(auth.userId, params.id);
  if (!existing) return NextResponse.json({ error: "Objectif introuvable" }, { status: 404 });
  const parsed = goalPatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const d = parsed.data as Record<string, any>;
  const targetErr = targetAmountError({ ...d, type: d.type ?? existing.type }, existing.targetMode);
  if (targetErr) return NextResponse.json({ error: targetErr }, { status: 400 });
  const foreign = await foreignIdProblem(auth.userId, { debtId: d.debtId });
  if (foreign) return NextResponse.json({ error: foreign }, { status: 404 });
  const owner = ownerInput(auth, d.ownerId); if (owner instanceof NextResponse) return owner;
  const data = { ...goalData(d), ...ownerData(owner) } as any;
  // Clôture : prévu vs réel figé (mis de côté, dépensé, par ligne), puis archivage
  if (d.status === "closed" && existing.status !== "closed") {
    const monthly = await prisma.monthEntry.findMany({ where: { userId: auth.userId, OR: [{ projectId: existing.id }, ...(existing.linkedCategory ? [{ category: existing.linkedCategory, projectId: null }] : [])] } });
    const daySpending = await prisma.dayEntry.findMany({ where: { userId: auth.userId, projectId: existing.id } });
    const spending = projectSpending(monthly as any, { id: existing.id, linkedCategory: existing.linkedCategory, daySpending: daySpending as any });
    const t = projectTracking({ target: existing.targetAmount, contributions: existing.contributions, lines: existing.lines, spending });
    data.closingSummary = { at: new Date().toISOString(), target: existing.targetAmount, setAside: t.setAside, spent: t.spent, budgetTotal: t.budgetTotal,
      lines: t.lines.map((l) => ({ name: l.name, budget: l.budget, spent: l.spent })) };
    data.archived = true;
  }
  await prisma.$transaction(async (tx) => {
    await tx.goal.update({ where: { id: existing.id }, data });
    if (d.lines) {
      const keep = d.lines.filter((l: any) => l.id).map((l: any) => l.id);
      await tx.goalLine.deleteMany({ where: { goalId: existing.id, id: { notIn: keep } } });
      for (const [i, l] of d.lines.entries()) {
        if (l.id && existing.lines.some((x) => x.id === l.id)) await tx.goalLine.update({ where: { id: l.id }, data: { name: l.name, budget: l.budget ?? null, order: i } });
        else await tx.goalLine.create({ data: { goalId: existing.id, name: l.name, budget: l.budget ?? null, order: i } });
      }
    }
  });
  return NextResponse.json(await prisma.goal.findUnique({ where: { id: existing.id }, include: { lines: { orderBy: { order: "asc" } }, contributions: true } }));
}

async function deleteHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const existing = await own(auth.userId, params.id);
  if (!existing) return NextResponse.json({ error: "Objectif introuvable" }, { status: 404 });
  // Les dépenses liées restent dans l'historique (seul le lien est retiré)
  await prisma.monthEntry.updateMany({ where: { userId: auth.userId, projectId: existing.id }, data: { projectId: null, projectLineId: null } });
  await prisma.goal.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true });
}
export const PATCH = safeRoute("/api/goals/[id] PATCH", patchHandler);
export const DELETE = safeRoute("/api/goals/[id] DELETE", deleteHandler);
