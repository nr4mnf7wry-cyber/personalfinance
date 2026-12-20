import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const d = await prisma.dividend.findUnique({ where: { id: params.id } });
  if (!d || d.userId !== (session.user as any).id) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  await prisma.dividend.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
