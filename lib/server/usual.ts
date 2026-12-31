// Montants habituels d'un mois (lib/calendar/usual.ts) lus en base : même estimation dans Saisie, Ce mois et Vue d'ensemble.
import { usualLines, USUAL_WINDOW, type UsualLine } from "@/lib/calendar/usual";
import { localToday } from "@/lib/dates";
import { fromIndex, monthIndex, monthKey } from "@/lib/month";
import { prisma } from "@/lib/prisma";

export async function usualOf(userId: string, year: number, month: number): Promise<UsualLine[]> {
  const [ty, tm] = localToday().split("-").map(Number); const T = monthIndex(year, month);
  if (T < monthIndex(ty, tm)) return []; // mois terminé : seulement ce qui est saisi
  const years = Array.from(new Set([fromIndex(T - USUAL_WINDOW).year, fromIndex(T - 1).year]));
  const [rows, cats, planned] = await Promise.all([
    prisma.monthEntry.findMany({ where: { userId, group: { in: ["revenus", "fixes"] }, year: { in: years } }, select: { year: true, month: true, group: true, category: true, subCategory: true, amount: true, undated: true, pastShare: true } }),
    prisma.category.findMany({ where: { userId, group: { in: ["revenus", "fixes"] } } }),
    // Charge planifiée un jour, même retirée ou terminée : c'est elle qui dit si elle est due, pas l'habitude
    prisma.fixedCost.findMany({ where: { userId, confirmed: true }, select: { category: true } }),
  ]);
  const ym = monthKey(year, month); const governed = new Set(planned.map((f) => f.category));
  const live = new Set(cats.filter((c) => !c.archived && !(c.expiresAt && localToday(c.expiresAt).slice(0, 7) < ym)).map((c) => `${c.group}|${c.name}`));
  return usualLines(rows.filter((r) => !("other" in r)), { year, month }, { year: ty, month: tm }, (g, c) => !live.has(`${g}|${c}`) || (g === "fixes" && governed.has(c)));
}
