import { NextResponse } from "next/server";
import { z } from "zod";
import { computeLoanEndDate } from "@/lib/finance/loan";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { ownerData, ownerInput } from "@/lib/server/owner";
import { safeRoute } from "@/lib/server/readError";

const schema = z.object({
  name: z.string().min(1).max(200).optional(),
  type: z.enum(["car", "house", "personal", "real_estate_investment", "other"]).optional(),
  startDate: z.string().max(40).optional(),
  amount: z.number().optional(),
  interestRatePct: z.number().optional(),
  durationMonths: z.number().int().positive().optional(),
  monthlyPayment: z.number().optional(),
  notes: z.string().max(2000).optional(),
  assetId: z.string().max(60).nullable().optional(), // actif financé
  ownerId: z.string().max(64).nullable().optional(), // compte à deux : membre, ou null = au couple
});

// PATCH /api/debts/:id -> modifie la dette et resynchronise la catégorie liée
// (nom + date de fin) si le nom, la date de début ou la durée changent
async function patchHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const existing = await prisma.debt.findUnique({ where: { id: params.id } });
  if (!existing || existing.userId !== userId) {
    return NextResponse.json({ error: "Dette introuvable" }, { status: 404 });
  }

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;
  const owner = ownerInput(auth, d.ownerId); if (owner instanceof NextResponse) return owner;
  if (d.assetId && !(await prisma.privateInvestment.findFirst({ where: { id: d.assetId, userId }, select: { id: true } }))) return NextResponse.json({ error: "Actif introuvable" }, { status: 404 });

  const updated = await prisma.debt.update({
    where: { id: params.id },
    data: { ...ownerData(owner),
      ...(d.name !== undefined ? { name: d.name } : {}),
      ...(d.type !== undefined ? { type: d.type } : {}),
      ...(d.startDate !== undefined ? { startDate: new Date(d.startDate) } : {}),
      ...(d.amount !== undefined ? { amount: d.amount } : {}),
      ...(d.interestRatePct !== undefined ? { interestRatePct: d.interestRatePct } : {}),
      ...(d.durationMonths !== undefined ? { durationMonths: d.durationMonths } : {}),
      ...(d.monthlyPayment !== undefined ? { monthlyPayment: d.monthlyPayment } : {}),
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
      ...(d.assetId !== undefined ? { assetId: d.assetId } : {}),
    },
  });

  // Resynchronise la catégorie liée si le nom, la date de début, la durée ou la mensualité ont changé
  if (existing.linkedCategoryId && (d.name !== undefined || d.startDate !== undefined || d.durationMonths !== undefined || d.monthlyPayment !== undefined)) {
    const newEndDate = computeLoanEndDate(
      d.startDate !== undefined ? new Date(d.startDate) : existing.startDate,
      d.durationMonths ?? existing.durationMonths
    );
    await prisma.category.update({
      where: { id: existing.linkedCategoryId },
      data: {
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.monthlyPayment !== undefined ? { defaultAmount: d.monthlyPayment } : {}),
        expiresAt: newEndDate,
      },
    }).catch(() => {}); // si la catégorie a été supprimée manuellement entre-temps, on ignore
  }

  return NextResponse.json(updated);
}

// DELETE /api/debts/:id -> supprime la dette et sa catégorie liée (garde l'historique déjà saisi)
async function deleteHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const existing = await prisma.debt.findUnique({ where: { id: params.id } });
  if (!existing || existing.userId !== userId) {
    return NextResponse.json({ error: "Dette introuvable" }, { status: 404 });
  }

  if (existing.linkedCategoryId) {
    await prisma.category.delete({ where: { id: existing.linkedCategoryId } }).catch(() => {});
  }
  await prisma.debt.delete({ where: { id: params.id } });

  return NextResponse.json({ ok: true });
}
export const PATCH = safeRoute("/api/debts/[id] PATCH", patchHandler);
export const DELETE = safeRoute("/api/debts/[id] DELETE", deleteHandler);
