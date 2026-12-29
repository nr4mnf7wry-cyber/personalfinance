import { NextResponse } from "next/server";
import { plannedCreate } from "@/lib/planner/schema";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeRoute } from "@/lib/server/readError";

// POST /api/planned → nouvelle dépense (ou rentrée) prévue, datée ou « à planifier »
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = plannedCreate.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const d = p.data;
  if (d.projectId && !(await prisma.goal.findFirst({ where: { id: d.projectId, userId: auth.userId } }))) return NextResponse.json({ error: "Projet introuvable" }, { status: 404 });
  return NextResponse.json(await prisma.plannedItem.create({ data: { userId: auth.userId, ...d, projectId: d.projectId ?? null } }));
}
export const POST = safeRoute("/api/planned POST", postHandler);
