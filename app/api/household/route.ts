import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { inviteCutoff } from "@/lib/server/invite";

// GET /api/household -> le foyer actuel (membres, invitations en attente non expirées), ou null
export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      household: {
        include: {
          members: { select: { id: true, name: true, email: true } },
          invites: { where: { usedAt: null, createdAt: { gte: inviteCutoff() } }, orderBy: { createdAt: "desc" } },
        },
      },
    },
  });

  return NextResponse.json({ household: user?.household ?? null });
}

// POST /api/household -> crée un nouveau foyer et y place l'utilisateur (doit ne pas déjà en avoir un)
export async function POST() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (existing?.householdId) {
    return NextResponse.json({ error: "Tu fais déjà partie d'un foyer" }, { status: 409 });
  }

  const household = await prisma.household.create({ data: {} });
  await prisma.user.update({ where: { id: userId }, data: { householdId: household.id } });

  return NextResponse.json({ household }, { status: 201 });
}
