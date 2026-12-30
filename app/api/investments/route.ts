import { NextResponse } from "next/server";
import { z } from "zod";
import { EMPLOYER_ACQ } from "@/lib/finance/lots";
import { fetchEcbRateToEur, fxDay } from "@/lib/fx/historical";
import { prisma } from "@/lib/prisma";
import { lotFields, lotData, lotProblem } from "@/lib/schemas/lotSchema";
import { requireUser } from "@/lib/server/api";
import { logRouteError } from "@/lib/server/logError";
import { encryptionAvailable, LOT_TAX_UNREADABLE_MSG, LotTaxUnreadable, lotTaxNeedsKey, needsLotTaxMigration, openLotTax, providedLotTax, readLotTax, sealLotTax } from "@/lib/server/lotTaxStore";
import { ownerData, ownerInput } from "@/lib/server/owner";
import { readFailed, safeGet, safeRoute } from "@/lib/server/readError";
import { NO_KEY } from "@/lib/server/taxAuth";

// Colonne lotTaxEnc ajoutée par la migration 20261225010000_lot_tax_encrypted : absente du client
// Prisma tant qu'il n'est pas régénéré.
const table = () => prisma.transaction as any;

async function getHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;

  let rows: any[];
  try {
    rows = await table().findMany({
      where: { userId: auth.userId },
      orderBy: { date: "desc" },
    });
  } catch (err) {
    return readFailed("/api/investments", err, "Lecture des transactions impossible.");
  }
  const canSeal = encryptionAvailable();
  const out = [];
  for (const r of rows) {
    let tax;
    try { tax = readLotTax(r); }
    catch (err) {
      // Chiffré illisible : erreur explicite, jamais des lots présentés sans leurs données fiscales
      if (err instanceof LotTaxUnreadable) { console.error(`Transaction ${r.id} : déchiffrement impossible`); return NextResponse.json({ error: LOT_TAX_UNREADABLE_MSG }, { status: 500 }); }
      throw err;
    }
    // Données de paie d'un lot : visibles par son propriétaire seulement (compte à deux)
    out.push(openLotTax(r, auth.couple && r.ownerId && r.ownerId !== auth.actorId ? { taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null } : tax));
    // Migration paresseuse : chiffrer puis vider les colonnes en clair (une seule fois par ligne)
    if (canSeal && !auth.couple && needsLotTaxMigration(r)) {
      await table().updateMany({ where: { id: r.id, userId: auth.userId, lotTaxEnc: null }, data: sealLotTax(auth.userId, tax) })
        .catch((err: unknown) => logRouteError("/api/investments chiffrement", err));
    }
  }
  return NextResponse.json(out);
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
  ownerId: z.string().max(64).nullable().optional(), // compte à deux : membre, ou null = au couple
  ...lotFields,
});

// Ajout manuel d'une transaction (complément à celles générées depuis /input)
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;
  const owner = ownerInput(auth, d.ownerId, true); if (owner instanceof NextResponse) return owner;
  const problem = lotProblem(d);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  // Données fiscales de paie : jamais enregistrées en clair (refus sans clé, comme le profil fiscal)
  const tax = providedLotTax(d);
  const taxData = tax ? { taxableBenefit: tax.taxableBenefit ?? null, benefitTaxYear: tax.benefitTaxYear ?? null, payrollTaxWithheld: tax.payrollTaxWithheld ?? null } : null;
  if (taxData && lotTaxNeedsKey(taxData) && !encryptionAvailable()) return NO_KEY();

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
  const tx = await table().create({
    data: {
      userId, ...ownerData(owner),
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
      ...(taxData ? sealLotTax(userId, taxData) : {}),
      // colonne ajoutée par la migration 20261225000000_fx_rate_to_eur (client Prisma à régénérer)
      ...({ fxRateToEur } as {}),
    },
  });
  // Lot reçu de l'employeur : l'instrument est marqué « action de l'employeur » (allocation, concentration)
  if (d.acquisitionType && EMPLOYER_ACQ.has(d.acquisitionType)) await prisma.instrument.update({ where: { id: instrumentId }, data: { isEmployer: true } });

  return NextResponse.json(openLotTax(tx, taxData ?? readLotTax(tx)), { status: 201 });
}
export const POST = safeRoute("/api/investments POST", postHandler);
export const GET = safeGet("/api/investments", getHandler);
