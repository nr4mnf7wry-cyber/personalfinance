import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchEcbRateToEur, fxDay } from "@/lib/fx/historical";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { readFailed, safeRoute } from "@/lib/server/readError";

export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    const list = await prisma.dividend.findMany({ where: { userId: auth.userId }, orderBy: { date: "desc" } });
    return NextResponse.json(list);
  } catch (err) {
    return readFailed("/api/dividends", err, "Lecture des dividendes impossible.");
  }
}

const schema = z.object({
  instrumentId: z.string().min(1).max(64),
  date: z.string().max(40),
  gross: z.number().positive(),
  withholdingTax: z.number().min(0).default(0),
  currency: z.string().length(3).default("EUR"),
  note: z.string().max(200).optional(),
}).refine((d) => d.withholdingTax <= d.gross, { message: "Le précompte ne peut pas dépasser le montant brut." });

async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const d = parsed.data;
  const inst = await prisma.instrument.findUnique({ where: { id: d.instrumentId } });
  if (!inst || inst.userId !== userId) return NextResponse.json({ error: "Instrument introuvable" }, { status: 404 });
  // taux BCE du jour du dividende, figé (EUR = 1 ; échec du service : null, jamais de valeur de repli)
  const fxRateToEur = await fetchEcbRateToEur(d.currency, fxDay(d.date));
  const created = await prisma.dividend.create({ data: { userId, instrumentId: d.instrumentId, date: new Date(d.date), gross: d.gross, withholdingTax: d.withholdingTax, net: Math.round((d.gross - d.withholdingTax) * 100) / 100, currency: d.currency.toUpperCase(), note: d.note,
    ...({ fxRateToEur } as {}) } }); // colonne de la migration 20261225000000_fx_rate_to_eur (client Prisma à régénérer)
  return NextResponse.json(created, { status: 201 });
}
export const POST = safeRoute("/api/dividends POST", postHandler);
