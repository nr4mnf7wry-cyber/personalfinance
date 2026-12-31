import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { fetchPrices } from "@/lib/server/priceProviders";
import { safeRoute } from "@/lib/server/readError";
import { readHistories } from "../histories";

// POST /api/prices/refresh -> met à jour les prix de tous les instruments de l'utilisateur,
// enregistre l'historique, puis renvoie l'historique complet par instrument.
// Historique complété depuis la première transaction (nécessaire au TWR) quand il manque.
// Chaque instrument est mis à jour indépendamment (allSettled) : une erreur technique sur l'un est
// signalée pour lui seul, et l'historique enregistré de tous est toujours renvoyé.
async function postHandler() {
  const auth = await requireUser({ anyView: true }); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;
  if (auth.preview) return NextResponse.json({ histories: await readHistories(auth), errors: {}, refreshedAt: new Date().toISOString() }); // aperçu : jamais écrit, les cours sont mis à jour dans chaque compte
  const email = auth.email;

  const instruments = await prisma.instrument.findMany({
    where: { userId },
    include: { transactions: { select: { date: true }, orderBy: { date: "asc" }, take: 1 }, prices: { orderBy: { date: "asc" }, take: 1, select: { date: true } } },
  });

  const errors: Record<string, string> = {};
  const today = new Date().toISOString().slice(0, 10);
  const results = await Promise.allSettled(instruments.map(async (i: any) => {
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
  results.forEach((r, k) => {
    if (r.status === "rejected") { errors[instruments[k].id] = "Mise à jour du cours impossible (erreur technique) : dernier cours enregistré conservé."; console.error("Erreur mise à jour des cours (instrument)"); }
  });

  const histories = await readHistories(auth);
  return NextResponse.json({ histories, errors, refreshedAt: new Date().toISOString() });
}
export const POST = safeRoute("/api/prices/refresh POST", postHandler);
