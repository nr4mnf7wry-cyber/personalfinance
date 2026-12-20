import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { taxUser } from "@/lib/server/taxAuth";

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const u = await taxUser(); if (u instanceof NextResponse) return u;
  await prisma.taxScenario.deleteMany({ where: { id: params.id, userId: u.userId } });
  return NextResponse.json({ ok: true });
}
