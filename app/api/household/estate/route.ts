import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { presentAsset } from "@/lib/server/estate";

// Inventaire successoral des AUTRES membres du foyer — uniquement ceux qui ont activé
// le partage du module « estate ». Lecture seule.
export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;
  const me = await prisma.user.findUnique({ where: { id: userId } });
  if (!me?.householdId) return NextResponse.json({ members: [] });
  const others = await prisma.user.findMany({ where: { householdId: me.householdId, id: { not: userId } }, select: { id: true, name: true, email: true } });
  const members = [];
  for (const m of others) {
    const share = await prisma.sharingSetting.findUnique({ where: { userId_module: { userId: m.id, module: "estate" } } });
    if (!share?.visible) continue;
    const assets = await prisma.estateAsset.findMany({ where: { userId: m.id }, include: { beneficiaries: true } });
    members.push({ id: m.id, name: m.name || m.email, assets: assets.map(presentAsset) });
  }
  return NextResponse.json({ members });
}
