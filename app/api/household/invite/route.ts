import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";

// POST /api/household/invite -> génère un code d'invitation à usage unique
export async function POST() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.householdId) {
    return NextResponse.json({ error: "Crée d'abord un foyer" }, { status: 400 });
  }

  const code = crypto.randomBytes(4).toString("hex").toUpperCase(); // ex: "A1B2C3D4"

  const invite = await prisma.householdInvite.create({
    data: { householdId: user.householdId, code, createdByUserId: userId },
  });

  return NextResponse.json(invite, { status: 201 });
}
