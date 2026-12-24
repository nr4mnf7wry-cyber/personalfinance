import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { logRouteError } from "@/lib/server/logError";
import { readFailed } from "@/lib/server/readError";

// GET /api/categories -> toutes les catégories de l'utilisateur (tous groupes confondus)
export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;

  try {
    const categories = await prisma.category.findMany({
      where: { userId: auth.userId },
      orderBy: [{ group: "asc" }, { order: "asc" }, { name: "asc" }],
    });
    return NextResponse.json(categories);
  } catch (err) {
    return readFailed("/api/categories", err, "Lecture des catégories impossible.");
  }
}

const schema = z.object({
  group: z.enum(["revenus", "fixes", "variables", "epargne"]),
  name: z.string().min(1).max(200),
  expiresAt: z.string().max(40).nullable().optional(), // ISO, pour un frais fixe temporaire
  isInvestment: z.boolean().optional(),
  isAdjustment: z.boolean().optional(),
});

// POST /api/categories -> créer une nouvelle catégorie pour l'utilisateur
export async function POST(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;

  try {
    const category = await prisma.category.create({
      data: {
        userId,
        group: d.group,
        name: d.name.trim(),
        expiresAt: d.expiresAt ? new Date(d.expiresAt) : null,
        isInvestment: d.isInvestment ?? false,
        isAdjustment: d.isAdjustment ?? false,
      },
    });
    return NextResponse.json(category, { status: 201 });
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json({ error: "Une catégorie de ce nom existe déjà dans ce groupe" }, { status: 409 });
    }
    logRouteError("/api/categories POST", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
