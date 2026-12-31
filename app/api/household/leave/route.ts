import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma, prismaBase } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { dropPreview } from "@/lib/server/coupleStore";
import { safeRoute } from "@/lib/server/readError";

// POST /api/household/leave -> quitte le foyer actuel (ne supprime aucune donnée personnelle).
// Tous les modules repassent en privé : dans un autre foyer, le partage devra être réactivé explicitement.
async function postHandler() {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const me = await prisma.user.findUnique({ where: { id: userId }, select: { household: { select: { id: true, spaceUserId: true } } } });
  if (me?.household?.spaceUserId) return NextResponse.json({ error: "Séparez d'abord le compte à deux" }, { status: 409 });
  if (me?.household) await prisma.household.update({ where: { id: me.household.id }, data: { mergeRequestedBy: null, mergeRequestedAt: null, mergeFrom: null, mergeConfirmedBy: null, mergeChoices: Prisma.DbNull } });
  if (me?.household) await dropPreview(prismaBase, me.household.id);

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { householdId: null } }),
    prisma.sharingSetting.updateMany({ where: { userId }, data: { visible: false } }),
  ]);
  return NextResponse.json({ ok: true });
}
export const POST = safeRoute("/api/household/leave POST", postHandler);
