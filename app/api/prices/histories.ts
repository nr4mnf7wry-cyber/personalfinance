import { prisma } from "@/lib/prisma";

export type StoredPoint = { date: string; price: number; currency: string; source: string };

/** Historique de prix enregistré (base), par instrument — lu indépendamment de toute mise à jour externe. */
export async function readHistories(userId: string): Promise<Record<string, StoredPoint[]>> {
  const all = await prisma.priceHistory.findMany({ where: { instrument: { userId } }, orderBy: { date: "asc" }, select: { instrumentId: true, date: true, price: true, currency: true, source: true } });
  const histories: Record<string, StoredPoint[]> = {};
  for (const p of all) (histories[p.instrumentId] ??= []).push({ date: p.date.toISOString().slice(0, 10), price: p.price, currency: p.currency, source: p.source });
  return histories;
}
