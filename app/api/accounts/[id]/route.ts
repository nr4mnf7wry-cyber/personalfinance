import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { ownerData, ownerInput } from "@/lib/server/owner";
import { safeRoute } from "@/lib/server/readError";

const schema = z.object({
  name: z.string().min(1).max(200).optional(),
  categoryIds: z.array(z.string().max(200)).max(500).optional(),
  balance: z.number().optional(),
  allocationPct: z.number().nullable().optional(),
  monthlyBudget: z.number().nullable().optional(),
  order: z.number().optional(),
  ownerId: z.string().max(64).nullable().optional(), // compte à deux : membre, ou null = au couple
});

async function patchHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const existing = await prisma.bankAccount.findUnique({ where: { id: params.id } });
  if (!existing || existing.userId !== userId) {
    return NextResponse.json({ error: "Compte introuvable" }, { status: 404 });
  }

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;
  const owner = ownerInput(auth, d.ownerId); if (owner instanceof NextResponse) return owner;

  const updated = await prisma.bankAccount.update({
    where: { id: params.id },
    data: { ...ownerData(owner),
      ...(d.name !== undefined ? { name: d.name } : {}),
      ...(d.categoryIds !== undefined ? { categoryIds: d.categoryIds } : {}),
      ...(d.balance !== undefined ? { balance: d.balance } : {}),
      ...(d.allocationPct !== undefined ? { allocationPct: d.allocationPct } : {}),
      ...(d.monthlyBudget !== undefined ? { monthlyBudget: d.monthlyBudget } : {}),
      ...(d.order !== undefined ? { order: d.order } : {}),
    },
  });

  return NextResponse.json(updated);
}

async function deleteHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const existing = await prisma.bankAccount.findUnique({ where: { id: params.id } });
  if (!existing || existing.userId !== userId) {
    return NextResponse.json({ error: "Compte introuvable" }, { status: 404 });
  }

  await prisma.bankAccount.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
export const PATCH = safeRoute("/api/accounts/[id] PATCH", patchHandler);
export const DELETE = safeRoute("/api/accounts/[id] DELETE", deleteHandler);
