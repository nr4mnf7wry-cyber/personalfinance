import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";

// POST /api/household/leave -> quitte le foyer actuel (ne supprime aucune donnée personnelle).
// Tous les modules repassent en privé : dans un autre foyer, le partage devra être réactivé explicitement.
export async function POST() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { householdId: null } }),
    prisma.sharingSetting.updateMany({ where: { userId }, data: { visible: false } }),
  ]);
  return NextResponse.json({ ok: true });
}
