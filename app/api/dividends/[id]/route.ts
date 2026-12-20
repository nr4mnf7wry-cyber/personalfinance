import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const d = await prisma.dividend.findUnique({ where: { id: params.id } });
  if (!d || d.userId !== auth.userId) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  await prisma.dividend.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
