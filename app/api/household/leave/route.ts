import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";

// POST /api/household/leave -> quitte le foyer actuel (ne supprime aucune donnée personnelle)
export async function POST() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  await prisma.user.update({ where: { id: userId }, data: { householdId: null } });
  return NextResponse.json({ ok: true });
}
