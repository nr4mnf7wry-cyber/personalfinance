import { NextResponse } from "next/server";
import { z } from "zod";
import { ASSET_KINDS } from "@/lib/finance/assets";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { ownerData, ownerInput } from "@/lib/server/owner";
import { safeRoute } from "@/lib/server/readError";

const schema = z.object({
  name: z.string().min(1).max(200).optional(),
  amountInvested: z.number().finite().min(0).optional(),
  currency: z.string().max(10).optional(),
  startDate: z.string().max(40).optional(),
  kind: z.enum(ASSET_KINDS).optional(),
  evolutionPct: z.number().min(-90).max(100).nullable().optional(),
  ownershipPct: z.number().gt(0).max(100).optional(),
  notes: z.string().max(2000).optional(),
  closedAt: z.string().max(40).nullable().optional(),
  closedAmount: z.number().nullable().optional(),
  ownerId: z.string().max(64).nullable().optional(), // compte à deux : membre, ou null = au couple
});

async function patchHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const existing = await prisma.privateInvestment.findUnique({ where: { id: params.id } });
  if (!existing || existing.userId !== userId) {
    return NextResponse.json({ error: "Investissement introuvable" }, { status: 404 });
  }

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;
  const owner = ownerInput(auth, d.ownerId); if (owner instanceof NextResponse) return owner;

  const updated = await prisma.privateInvestment.update({
    where: { id: params.id },
    data: { ...ownerData(owner),
      ...(d.name !== undefined ? { name: d.name } : {}),
      ...(d.amountInvested !== undefined ? { amountInvested: d.amountInvested } : {}),
      ...(d.currency !== undefined ? { currency: d.currency.toUpperCase() } : {}),
      ...(d.startDate !== undefined ? { startDate: new Date(d.startDate) } : {}),
      ...(d.kind !== undefined ? { kind: d.kind } : {}),
      ...(d.evolutionPct !== undefined ? { evolutionPct: d.evolutionPct } : {}),
      ...(d.ownershipPct !== undefined ? { ownershipPct: d.ownershipPct } : {}),
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
      ...(d.closedAt !== undefined ? { closedAt: d.closedAt ? new Date(d.closedAt) : null } : {}),
      ...(d.closedAmount !== undefined ? { closedAmount: d.closedAmount } : {}),
    },
  });

  // Anciens actifs : la première estimation était une copie du prix d'achat ; elle suit le prix et la date corrigés
  if (d.amountInvested !== undefined || d.startDate !== undefined) {
    await prisma.privateInvestmentValuation.updateMany({ where: { investmentId: params.id, note: "Valeur initiale" }, data: { date: updated.startDate, estimatedValue: updated.amountInvested } });
  }

  return NextResponse.json(updated);
}

async function deleteHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const existing = await prisma.privateInvestment.findUnique({ where: { id: params.id } });
  if (!existing || existing.userId !== userId) {
    return NextResponse.json({ error: "Investissement introuvable" }, { status: 404 });
  }

  await prisma.privateInvestment.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
export const PATCH = safeRoute("/api/private-investments/[id] PATCH", patchHandler);
export const DELETE = safeRoute("/api/private-investments/[id] DELETE", deleteHandler);
