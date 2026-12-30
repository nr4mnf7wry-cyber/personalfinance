import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { separateAccounts } from "@/lib/server/coupleStore";
import { safeRoute } from "@/lib/server/readError";
import { forgetSpace } from "@/lib/server/space";

export const maxDuration = 60;
// POST /api/couple/separate → chacun retrouve un compte personnel : ce qui est à lui, et la moitié du commun
async function postHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  if (!auth.couple) return NextResponse.json({ error: "Vous n'avez pas de compte à deux" }, { status: 409 });
  const u = await prisma.user.findUnique({ where: { id: auth.actorId }, select: { householdId: true } });
  await separateAccounts(u!.householdId!, auth.userId, auth.couple);
  auth.couple.forEach((m) => forgetSpace(m.id));
  return NextResponse.json({ ok: true });
}
export const POST = safeRoute("/api/couple/separate POST", postHandler);
