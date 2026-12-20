import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const u = await requireUser(); if (u instanceof NextResponse) return u;
  await prisma.taxScenario.deleteMany({ where: { id: params.id, userId: u.userId } });
  return NextResponse.json({ ok: true });
}
