// Écriture des montants datés : maintient l'invariant « total du mois = sans date + somme des datées ».
import { monthTotal } from "@/lib/calendar/consistency";
import { prisma } from "@/lib/prisma";

type Key = { userId: string; year: number; month: number; group: string; category: string; subCategory: string };

/** Recalcule la ligne mensuelle d'une catégorie après une modification de ses sous-lignes datées. */
export async function recomputeLine(db: any, k: Key) {
  const days = await db.dayEntry.findMany({ where: { userId: k.userId, year: k.year, month: k.month, group: k.group, category: k.category, subCategory: k.subCategory } });
  const datedSum = days.reduce((a: number, d: { amount: number }) => a + d.amount, 0);
  const existing = await db.monthEntry.findUnique({ where: { userId_year_month_group_category_subCategory: k } });
  const t = monthTotal(existing ? { amount: existing.amount, undated: existing.undated } : null, datedSum, false);
  if (!existing && days.length === 0) return null;
  if (days.length === 0 && t.undated === 0 && existing && !existing.transactionId) { await db.monthEntry.delete({ where: { id: existing.id } }); return null; }
  return db.monthEntry.upsert({ where: { userId_year_month_group_category_subCategory: k }, update: { amount: t.amount, undated: t.undated },
    create: { ...k, amount: t.amount, undated: t.undated, tags: [] } });
}

/** Somme des montants datés d'une catégorie-mois (pour la saisie des totaux du mois). */
export async function datedSum(k: Key) {
  const days = await prisma.dayEntry.findMany({ where: { userId: k.userId, year: k.year, month: k.month, group: k.group, category: k.category, subCategory: k.subCategory } });
  return Math.round(days.reduce((a, d) => a + d.amount, 0) * 100) / 100;
}
