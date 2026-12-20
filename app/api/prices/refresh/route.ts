import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchPrices } from "@/lib/server/priceProviders";

// POST /api/prices/refresh -> met à jour les prix de tous les instruments de l'utilisateur,
// enregistre l'historique, puis renvoie l'historique complet par instrument.
// Historique complété depuis la première transaction (nécessaire au TWR) quand il manque.
export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const userId = (session.user as any).id;
  const email = session.user.email;

  const instruments = await prisma.instrument.findMany({
    where: { userId },
    include: { transactions: { select: { date: true }, orderBy: { date: "asc" }, take: 1 }, prices: { orderBy: { date: "asc" }, take: 1, select: { date: true } } },
  });

  const errors: Record<string, string> = {};
  const today = new Date().toISOString().slice(0, 10);
  await Promise.all(instruments.map(async (i: any) => {
    if (i.priceSource === "manual") return;
    const firstTx: Date | undefined = i.transactions[0]?.date;
    const firstPrice: Date | undefined = i.prices[0]?.date;
    const needsHistory = firstTx && (!firstPrice || firstPrice.getTime() > firstTx.getTime() - 7 * 86_400_000);
    const latest = await prisma.priceHistory.findFirst({ where: { instrumentId: i.id, source: { not: "manual" } }, orderBy: { date: "desc" }, select: { date: true, createdAt: true } });
    // déjà à jour aujourd'hui : pas d'appel externe
    if (!needsHistory && latest && latest.createdAt.toISOString().slice(0, 10) === today && Date.now() - latest.createdAt.getTime() < 15 * 60_000) return;
    const r = await fetchPrices(i, { email, since: needsHistory ? firstTx : undefined });
    if (!r.ok) { errors[i.id] = r.reason; return; }
    for (const p of r.points) {
      await prisma.priceHistory.upsert({
        where: { instrumentId_date_source: { instrumentId: i.id, date: new Date(p.date + "T00:00:00Z"), source: i.priceSource } },
        update: { price: p.price, currency: p.currency },
        create: { instrumentId: i.id, date: new Date(p.date + "T00:00:00Z"), price: p.price, currency: p.currency, source: i.priceSource },
      });
    }
  }));

  const all = await prisma.priceHistory.findMany({ where: { instrument: { userId } }, orderBy: { date: "asc" }, select: { instrumentId: true, date: true, price: true, currency: true, source: true } });
  const histories: Record<string, { date: string; price: number; currency: string; source: string }[]> = {};
  for (const p of all) (histories[p.instrumentId] ??= []).push({ date: p.date.toISOString().slice(0, 10), price: p.price, currency: p.currency, source: p.source });
  return NextResponse.json({ histories, errors, refreshedAt: new Date().toISOString() });
}
