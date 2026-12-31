import { prisma } from "@/lib/prisma";
import type { Auth } from "@/lib/server/api";

export type StoredPoint = { date: string; price: number; currency: string; source: string };

/** Historique de prix enregistré (base), par instrument — lu indépendamment de toute mise à jour externe. Aperçu à deux : les cours
 *  des deux comptes, comme après la fusion (même jour et même source des deux côtés : le premier compte l'emporte). */
export async function readHistories(auth: Pick<Auth, "userId" | "preview">): Promise<Record<string, StoredPoint[]>> {
  const titles = auth.preview?.titles ?? null; const of = new Map(Object.entries(titles ?? {}).flatMap(([id, olds]) => olds.map((o, rank) => [o, { id, rank }] as const)));
  const all = await prisma.priceHistory.findMany({ where: titles ? { instrumentId: { in: Array.from(of.keys()) } } : { instrument: { userId: auth.userId } }, orderBy: { date: "asc" }, select: { instrumentId: true, date: true, price: true, currency: true, source: true } });
  const histories: Record<string, StoredPoint[]> = {}; const twice = Object.values(titles ?? {}).some((olds) => olds.length > 1); const seen = new Set<string>();
  // Titre détenu par les deux : lu dans l'ordre des comptes, puis remis par date
  const rows = twice ? [...all].sort((a, b) => of.get(a.instrumentId)!.rank - of.get(b.instrumentId)!.rank) : all;
  for (const p of rows) {
    const id = of.get(p.instrumentId)?.id ?? p.instrumentId, date = p.date.toISOString().slice(0, 10); if (twice) { const k = `${id}|${date}|${p.source}`; if (seen.has(k)) continue; seen.add(k); }
    (histories[id] ??= []).push({ date, price: p.price, currency: p.currency, source: p.source });
  }
  if (twice) for (const h of Object.values(histories)) h.sort((a, b) => a.date.localeCompare(b.date));
  return histories;
}
