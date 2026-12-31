import { NextResponse } from "next/server";
import { fetchEcbRateToEur, fillFxRates } from "@/lib/fx/historical";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeRoute } from "@/lib/server/readError";

const MAX_ROWS = 200;

// POST /api/transactions/fx-backfill -> complète fxRateToEur (taux BCE du jour de l'opération) sur les
// transactions puis les dividendes de l'utilisateur qui n'en ont pas encore. Au plus 200 lignes par appel :
// rappeler tant que « remaining » > 0. Une ligne dont le taux est introuvable reste à null (aucune valeur de repli).
async function postHandler() {
  const auth = await requireUser({ anyView: true }); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;
  if (auth.preview) return NextResponse.json({ scanned: 0, updated: { transactions: 0, dividends: 0 }, notFound: 0, remaining: 0 }); // aperçu : complété dans chaque compte
  // colonne de la migration 20261225000000_fx_rate_to_eur : client Prisma à régénérer (typage souple d'ici là)
  // dates futures exclues (pas encore de cours) : elles ne bloquent pas le rattrapage des suivantes
  const where = { userId, fxRateToEur: null, date: { lte: new Date() } } as any;
  try {
    const txs = await prisma.transaction.findMany({ where, select: { id: true, currency: true, date: true }, orderBy: { date: "asc" }, take: MAX_ROWS });
    const divs = txs.length < MAX_ROWS
      ? await prisma.dividend.findMany({ where, select: { id: true, currency: true, date: true }, orderBy: { date: "asc" }, take: MAX_ROWS - txs.length })
      : [];
    const rate = (cur: string, day: string) => fetchEcbRateToEur(cur, day);
    const txUpd = await fillFxRates(txs, rate);
    const divUpd = await fillFxRates(divs, rate);
    // updateMany filtré sur userId : seules les lignes de l'utilisateur sont modifiées
    for (const u of txUpd) await prisma.transaction.updateMany({ where: { id: u.id, userId }, data: { fxRateToEur: u.fxRateToEur } as any });
    for (const u of divUpd) await prisma.dividend.updateMany({ where: { id: u.id, userId }, data: { fxRateToEur: u.fxRateToEur } as any });
    const [txLeft, divLeft] = await Promise.all([prisma.transaction.count({ where }), prisma.dividend.count({ where })]);
    return NextResponse.json({
      scanned: txs.length + divs.length,
      updated: { transactions: txUpd.length, dividends: divUpd.length },
      notFound: txs.length + divs.length - txUpd.length - divUpd.length,
      remaining: txLeft + divLeft,
    });
  } catch (err) {
    console.error("Erreur /api/transactions/fx-backfill:", (err as Error)?.message);
    return NextResponse.json({ error: "Rattrapage des taux impossible" }, { status: 500 });
  }
}
export const POST = safeRoute("/api/transactions/fx-backfill POST", postHandler);
