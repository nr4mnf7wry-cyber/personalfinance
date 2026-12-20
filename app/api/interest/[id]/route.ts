import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const x = await prisma.interestIncome.findUnique({ where: { id: params.id } });
  if (!x || x.userId !== auth.userId) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  await prisma.interestIncome.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
