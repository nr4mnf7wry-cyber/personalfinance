import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeRoute } from "@/lib/server/readError";

// DELETE /api/private-investments/:id/valuations/:valuationId -> retire une estimation
async function deleteHandler(_req: Request, { params }: { params: { id: string; valuationId: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const v = await prisma.privateInvestmentValuation.findFirst({ where: { id: params.valuationId, investmentId: params.id, investment: { userId: auth.userId } }, select: { id: true } });
  if (!v) return NextResponse.json({ error: "Estimation introuvable" }, { status: 404 });
  await prisma.privateInvestmentValuation.delete({ where: { id: v.id } });
  return NextResponse.json({ ok: true });
}
export const DELETE = safeRoute("/api/private-investments/[id]/valuations/[valuationId] DELETE", deleteHandler);
