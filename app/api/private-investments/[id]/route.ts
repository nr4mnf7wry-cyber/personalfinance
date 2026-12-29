import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeRoute } from "@/lib/server/readError";

const schema = z.object({
  name: z.string().min(1).max(200).optional(),
  amountInvested: z.number().optional(),
  currency: z.string().max(10).optional(),
  startDate: z.string().max(40).optional(),
  expectedReturnPct: z.number().nullable().optional(),
  notes: z.string().max(2000).optional(),
  closedAt: z.string().max(40).nullable().optional(),
  closedAmount: z.number().nullable().optional(),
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

  const updated = await prisma.privateInvestment.update({
    where: { id: params.id },
    data: {
      ...(d.name !== undefined ? { name: d.name } : {}),
      ...(d.amountInvested !== undefined ? { amountInvested: d.amountInvested } : {}),
      ...(d.currency !== undefined ? { currency: d.currency.toUpperCase() } : {}),
      ...(d.startDate !== undefined ? { startDate: new Date(d.startDate) } : {}),
      ...(d.expectedReturnPct !== undefined ? { expectedReturnPct: d.expectedReturnPct } : {}),
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
      ...(d.closedAt !== undefined ? { closedAt: d.closedAt ? new Date(d.closedAt) : null } : {}),
      ...(d.closedAmount !== undefined ? { closedAmount: d.closedAmount } : {}),
    },
  });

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
