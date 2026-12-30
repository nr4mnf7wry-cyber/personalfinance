import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { newInviteCode } from "@/lib/server/invite";
import { safeRoute } from "@/lib/server/readError";

// POST /api/household/invite -> génère un code d'invitation à usage unique, valable 48 h (128 bits)
async function postHandler() {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.householdId) {
    return NextResponse.json({ error: "Crée d'abord un foyer" }, { status: 400 });
  }

  const code = newInviteCode();

  const invite = await prisma.householdInvite.create({
    data: { householdId: user.householdId, code, createdByUserId: userId },
  });

  return NextResponse.json(invite, { status: 201 });
}
export const POST = safeRoute("/api/household/invite POST", postHandler);
