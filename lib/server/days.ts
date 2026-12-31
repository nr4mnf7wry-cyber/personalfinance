// Écriture des montants datés : maintient l'invariant « total du mois = sans date + somme des datées ».
import { monthTotal } from "@/lib/calendar/consistency";
import { occurrencesIn } from "@/lib/calendar/fixedCosts";
import { undatedKept } from "@/lib/calendar/month";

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

/** Paiement d'une charge dont le montant est déjà dans le total sans date de sa catégorie : cette part devient datée.
 *  À appeler AVANT d'enregistrer la ligne datée. */
export async function absorbUndated(db: any, k: Key, fixedCostId: string, amount: number) {
  const line = await db.monthEntry.findUnique({ where: { userId_year_month_group_category_subCategory: k } }); if (!line) return;
  
  const at = { userId: k.userId, year: k.year, month: k.month, group: "fixes", category: k.category };
  const [costs, days] = await Promise.all([db.fixedCost.findMany({ where: { userId: k.userId, category: k.category, archived: false } }), db.dayEntry.findMany({ where: at })]);
  const undated = undatedKept(occurrencesIn(costs, k.year, k.month), days, [{ ...line, undated: line.undated ?? line.amount }], fixedCostId, k.category, amount); if (undated !== (line.undated ?? line.amount)) await db.monthEntry.update({ where: { id: line.id }, data: { undated } });
}
