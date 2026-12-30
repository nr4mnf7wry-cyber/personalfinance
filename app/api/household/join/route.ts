import { NextResponse } from "next/server";
import { z } from "zod";
import { hitLimit } from "@/lib/loginLimit";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { inviteCutoff, inviteExpired, normalizeInviteCode } from "@/lib/server/invite";
import { safeRoute } from "@/lib/server/readError";

const schema = z.object({ code: z.string().min(1).max(64) });
const INVALID = () => NextResponse.json({ error: "Code invalide, expiré ou déjà utilisé" }, { status: 404 });

// POST /api/household/join -> rejoint le foyer associé à un code d'invitation valide (48 h, usage unique)
async function postHandler(req: Request) {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Code requis" }, { status: 400 });
  }

  // Tentatives limitées par utilisateur (deviner un code en ligne)
  const limit = await hitLimit(prisma, "householdJoin", userId);
  if (limit.locked) return NextResponse.json({ error: "Trop de tentatives — réessaie dans quelques minutes" }, { status: 429 });

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (user?.householdId) {
    return NextResponse.json({ error: "Tu fais déjà partie d'un foyer — quitte-le d'abord si tu veux en rejoindre un autre" }, { status: 409 });
  }

  const invite = await prisma.householdInvite.findUnique({ where: { code: normalizeInviteCode(parsed.data.code) } });
  if (!invite || invite.usedAt || inviteExpired(invite.createdAt)) return INVALID();

  // Compte à deux : deux personnes, pas davantage
  const home = await prisma.household.findUnique({ where: { id: invite.householdId }, select: { spaceUserId: true } });
  if (home?.spaceUserId) return INVALID();

  // Usage unique atomique : seule la requête qui marque le code comme utilisé rejoint le foyer.
  // Le partage repart de zéro (tous les modules privés) dans le nouveau foyer.
  const joined = await prisma.$transaction(async (tx) => {
    const used = await tx.householdInvite.updateMany({ where: { id: invite.id, usedAt: null, createdAt: { gte: inviteCutoff() } }, data: { usedAt: new Date() } });
    if (used.count !== 1) return false;
    await tx.user.update({ where: { id: userId }, data: { householdId: invite.householdId } });
    await tx.sharingSetting.updateMany({ where: { userId }, data: { visible: false } });
    return true;
  });
  if (!joined) return INVALID();

  return NextResponse.json({ ok: true, householdId: invite.householdId });
}
export const POST = safeRoute("/api/household/join POST", postHandler);
