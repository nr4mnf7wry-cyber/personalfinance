import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// Préférences d'interface de l'utilisateur (aucune donnée financière).
const schema = z.object({
  dashboard: z.array(z.object({ id: z.string().max(40), visible: z.boolean() })).max(30).optional(),
  onboardingDismissed: z.boolean().optional(),
}).strict();

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  try {
    const u = await prisma.user.findUnique({ where: { id: (session.user as any).id }, select: { preferences: true } });
    return NextResponse.json(u?.preferences ?? {});
  } catch {
    return NextResponse.json({});
  }
}

export async function PATCH(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Préférences invalides" }, { status: 400 });
  const id = (session.user as any).id;
  try {
    const u = await prisma.user.findUnique({ where: { id }, select: { preferences: true } });
    const merged = { ...((u?.preferences as object) ?? {}), ...parsed.data };
    await prisma.user.update({ where: { id }, data: { preferences: merged } });
    return NextResponse.json(merged);
  } catch {
    return NextResponse.json({ error: "Enregistrement impossible" }, { status: 500 });
  }
}
