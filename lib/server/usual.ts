// Montants habituels d'un mois (lib/calendar/usual.ts) lus en base : même estimation dans Saisie, Ce mois et Vue d'ensemble.
import { usualLines, USUAL_WINDOW, type UsualLine } from "@/lib/calendar/usual";
import { localToday } from "@/lib/dates";
import { fromIndex, monthIndex, monthKey } from "@/lib/month";
import { prisma } from "@/lib/prisma";

export async function usualOf(userId: string, year: number, month: number): Promise<UsualLine[]> {
  const [ty, tm] = localToday().split("-").map(Number); const T = monthIndex(year, month);
  if (T < monthIndex(ty, tm)) return []; // mois terminé : seulement ce qui est saisi
  const R = Math.min(T, monthIndex(ty, tm) + 1); const years = Array.from(new Set([fromIndex(R - USUAL_WINDOW).year, fromIndex(R - 1).year]));
  const [rows, cats, planned, debts] = await Promise.all([
    prisma.monthEntry.findMany({ where: { userId, group: { in: ["revenus", "fixes"] }, year: { in: years } }, select: { year: true, month: true, group: true, category: true, subCategory: true, amount: true, undated: true, pastShare: true } }),
    prisma.category.findMany({ where: { userId, group: { in: ["revenus", "fixes"] } } }),
    // Charge planifiée un jour, même retirée ou terminée : c'est elle qui dit si elle est due, pas l'habitude
    prisma.fixedCost.findMany({ where: { userId, confirmed: true }, select: { category: true, debtId: true } }),
    prisma.debt.findMany({ where: { userId, linkedCategoryId: { not: null } }, select: { id: true, linkedCategoryId: true } }),
  ]);
  const ym = monthKey(year, month); const linked = new Set(planned.map((f) => f.debtId)); const byLoan = new Set(debts.filter((d) => linked.has(d.id)).map((d) => d.linkedCategoryId));
  const governed = new Set([...planned.map((f) => f.category), ...cats.filter((c) => byLoan.has(c.id)).map((c) => c.name)]);
  const live = new Map(cats.filter((c) => !c.archived && !(c.expiresAt && localToday(c.expiresAt).slice(0, 7) < ym)).map((c) => [`${c.group}|${c.name}`, c]));
  const known = rows.filter((r) => !("other" in r)); const out = usualLines(known, { year, month }, { year: ty, month: tm }, (g, c) => !live.has(`${g}|${c}`) || (g === "fixes" && governed.has(c)));
  // Aucune charge fixe saisie jusqu'ici (compte neuf) : la mensualité connue d'un prêt est attendue dès le premier mois
  if (!known.some((r) => r.group === "fixes" && r.amount > 0)) for (const c of Array.from(live.values())) if (c.group === "fixes" && (c.defaultAmount ?? 0) > 0 && !governed.has(c.name)) out.push({ group: "fixes", category: c.name, amount: c.defaultAmount! });
  return out;
}
