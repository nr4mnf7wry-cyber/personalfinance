import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { moveCategory } from "@/lib/server/categoryMove";
import { safeRoute } from "@/lib/server/readError";

export const maxDuration = 60;
const schema = z.object({ into: z.string().min(1).max(64) });

// POST /api/categories/:id/unite { into } → les montants de cette catégorie s'ajoutent à ceux de l'autre, pour tous les mois ; elle disparaît
async function postHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = schema.safeParse(await req.json().catch(() => null));
  if (!p.success || p.data.into === params.id) return NextResponse.json({ error: "Choix illisible" }, { status: 400 });
  const cats = await prisma.category.findMany({ where: { userId: auth.userId, id: { in: [params.id, p.data.into] } } });
  const from = cats.find((c) => c.id === params.id), to = cats.find((c) => c.id === p.data.into);
  if (!from || !to) return NextResponse.json({ error: "Catégorie introuvable" }, { status: 404 });
  // Un revenu ne rejoint jamais une dépense, ni le revenu de l'autre personne
  if ((from.group === "revenus") !== (to.group === "revenus") || (from.group === "revenus" && from.ownerId !== to.ownerId)) return NextResponse.json({ error: "Ces deux lignes ne peuvent pas être réunies" }, { status: 400 });
  if (from.isAdjustment !== to.isAdjustment) return NextResponse.json({ error: "Ces deux lignes ne peuvent pas être réunies" }, { status: 400 });
  await moveCategory(auth.userId, from, { group: to.group, name: to.name }, { into: to.id, couple: auth.couple });
  return NextResponse.json({ ok: true, id: to.id });
}
export const POST = safeRoute("/api/categories/[id]/unite POST", postHandler);
