import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { writeFailed, safeRoute } from "@/lib/server/readError";

const schema = z.object({
  name: z.string().min(1).max(200).optional(),
  group: z.enum(["revenus", "fixes", "variables", "epargne"]).optional(),
  expiresAt: z.string().max(40).nullable().optional(),
  isInvestment: z.boolean().optional(),
  isAdjustment: z.boolean().optional(),
  parentGroup: z.string().max(40).nullable().optional(),
  order: z.number().optional(),
  monthlyBudget: z.number().min(0).nullable().optional(),
  softLimit: z.number().min(0).nullable().optional(),
  softLimitOn: z.boolean().optional(),
  archivedBudget: z.number().min(0).nullable().optional(),
  pillar: z.enum(["essentiel", "plaisir", "culture", "imprevu"]).nullable().optional(),
});

// PATCH /api/categories/:id -> renommer / changer de groupe / date d'expiration / flags
async function patchHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;

  // Vérifie que la catégorie appartient bien à l'utilisateur
  const existing = await prisma.category.findUnique({ where: { id: params.id } });
  if (!existing || existing.userId !== userId) {
    return NextResponse.json({ error: "Catégorie introuvable" }, { status: 404 });
  }

  try {
    const updated = await prisma.category.update({
      where: { id: params.id },
      data: {
        ...(d.name !== undefined ? { name: d.name.trim() } : {}),
        ...(d.group !== undefined ? { group: d.group } : {}),
        ...(d.expiresAt !== undefined ? { expiresAt: d.expiresAt ? new Date(d.expiresAt) : null } : {}),
        ...(d.isInvestment !== undefined ? { isInvestment: d.isInvestment } : {}),
        ...(d.isAdjustment !== undefined ? { isAdjustment: d.isAdjustment } : {}),
        ...(d.parentGroup !== undefined ? { parentGroup: d.parentGroup?.trim() || null } : {}),
        ...(d.order !== undefined ? { order: d.order } : {}),
        ...(d.monthlyBudget !== undefined ? { monthlyBudget: d.monthlyBudget } : {}),
        ...(d.softLimit !== undefined ? { softLimit: d.softLimit } : {}),
        ...(d.softLimitOn !== undefined ? { softLimitOn: d.softLimitOn } : {}),
        ...(d.archivedBudget !== undefined ? { archivedBudget: d.archivedBudget } : {}),
        ...(d.pillar !== undefined ? { pillar: d.pillar } : {}),
      },
    });

    // Si renommée et/ou déplacée vers un autre groupe, on met aussi à jour les
    // lignes déjà saisies pour que l'historique reste cohérent
    const nameChanged = d.name !== undefined && d.name.trim() !== existing.name;
    const groupChanged = d.group !== undefined && d.group !== existing.group;
    if (nameChanged || groupChanged) {
      await prisma.monthEntry.updateMany({
        where: { userId, group: existing.group, category: existing.name },
        data: {
          ...(nameChanged ? { category: d.name!.trim() } : {}),
          ...(groupChanged ? { group: d.group } : {}),
        },
      });
    }

    return NextResponse.json(updated);
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json({ error: "Une catégorie de ce nom existe déjà dans ce groupe" }, { status: 409 });
    }
    return writeFailed("/api/categories PATCH", err, "Erreur serveur");
  }
}

// DELETE /api/categories/:id -> supprimer la catégorie (garde l'historique déjà saisi)
async function deleteHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const existing = await prisma.category.findUnique({ where: { id: params.id } });
  if (!existing || existing.userId !== userId) {
    return NextResponse.json({ error: "Catégorie introuvable" }, { status: 404 });
  }

  await prisma.category.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
export const PATCH = safeRoute("/api/categories/[id] PATCH", patchHandler);
export const DELETE = safeRoute("/api/categories/[id] DELETE", deleteHandler);
