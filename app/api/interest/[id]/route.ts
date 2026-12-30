import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeRoute } from "@/lib/server/readError";

async function deleteHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  const x = await prisma.interestIncome.findUnique({ where: { id: params.id } });
  if (!x || x.userId !== auth.userId) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  await prisma.interestIncome.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
export const DELETE = safeRoute("/api/interest/[id] DELETE", deleteHandler);
