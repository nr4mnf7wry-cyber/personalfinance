import { NextResponse } from "next/server";
import { z } from "zod";
import { EMPLOYER_ACQ } from "@/lib/finance/lots";
import { fetchEcbRateToEur, fxDay } from "@/lib/fx/historical";
import { prisma } from "@/lib/prisma";
import { lotFields, lotData, lotProblem } from "@/lib/schemas/lotSchema";
import { requireUser } from "@/lib/server/api";
import { readFailed } from "@/lib/server/readError";

export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;

  try {
    const transactions = await prisma.transaction.findMany({
      where: { userId: auth.userId },
      orderBy: { date: "desc" },
    });
    return NextResponse.json(transactions);
  } catch (err) {
    return readFailed("/api/investments", err, "Lecture des transactions impossible.");
  }
}

const schema = z.object({
  date: z.string().max(40), // ISO
  ticker: z.string().min(1).max(40),
  label: z.string().max(200).optional(),
  type: z.enum(["achat", "vente"]).optional(),
  quantity: z.number(),
  unitPrice: z.number().min(0), // 0 pour des actions reçues gratuitement
  currency: z.string().max(10).optional(),
  sector: z.string().max(200).optional(),
  instrumentId: z.string().max(64).optional(),
  // coûts en devise de la transaction ; TOB distincte des frais de courtage
  fees: z.number().min(0).optional(),
  tob: z.number().min(0).optional(),
  otherTaxes: z.number().min(0).optional(),
  reyndersTax: z.number().min(0).optional(),
  cgtWithheld: z.number().min(0).optional(),
  ...lotFields,
});

// Ajout manuel d'une transaction (complément à celles générées depuis /input)
export async function POST(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;
  const problem = lotProblem(d);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const { userId } = auth;
  const ticker = d.ticker.toUpperCase();
  const currency = d.currency?.toUpperCase() || "EUR";
  // Rattache la transaction à son instrument (créé si nécessaire, type « à classer »)
  let instrumentId = d.instrumentId;
  if (instrumentId) {
    const inst = await prisma.instrument.findUnique({ where: { id: instrumentId } });
    if (!inst || inst.userId !== userId) return NextResponse.json({ error: "Instrument introuvable" }, { status: 404 });
  } else {
    const inst = await prisma.instrument.upsert({
      where: { userId_ticker: { userId, ticker } },
      update: {},
      create: { userId, ticker, name: d.label || ticker, currency, type: "unclassified", priceSource: "market", priceFrequency: "live" },
    });
    instrumentId = inst.id;
  }

  // taux BCE du jour de la transaction, figé (EUR = 1 ; échec du service : null, jamais de valeur de repli)
  const fxRateToEur = await fetchEcbRateToEur(currency, fxDay(d.date));
  const tx = await prisma.transaction.create({
    data: {
      userId,
      instrumentId,
      fees: d.fees ?? 0,
      tob: d.tob ?? 0,
      otherTaxes: d.otherTaxes ?? 0,
      reyndersTax: d.reyndersTax ?? 0,
      cgtWithheld: d.cgtWithheld ?? 0,
      date: new Date(d.date),
      ticker,
      label: d.label,
      type: d.type ?? "achat",
      quantity: d.quantity,
      unitPrice: d.unitPrice,
      currency,
      amount: d.quantity * d.unitPrice,
      sector: d.sector,
      ...lotData(d),
      // colonne ajoutée par la migration 20261225000000_fx_rate_to_eur (client Prisma à régénérer)
      ...({ fxRateToEur } as {}),
    },
  });
  // Lot reçu de l'employeur : l'instrument est marqué « action de l'employeur » (allocation, concentration)
  if (d.acquisitionType && EMPLOYER_ACQ.has(d.acquisitionType)) await prisma.instrument.update({ where: { id: instrumentId }, data: { isEmployer: true } });

  return NextResponse.json(tx, { status: 201 });
}
