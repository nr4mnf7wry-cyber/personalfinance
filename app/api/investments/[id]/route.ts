import { NextResponse } from "next/server";
import { z } from "zod";
import { EMPLOYER_ACQ } from "@/lib/finance/lots";
import { fetchEcbRateToEur, fxDay } from "@/lib/fx/historical";
import { prisma } from "@/lib/prisma";
import { lotFields, lotData, lotProblem } from "@/lib/schemas/lotSchema";
import { requireUser } from "@/lib/server/api";
import { encryptionAvailable, LOT_TAX_UNREADABLE_MSG, LotTaxUnreadable, lotTaxNeedsKey, openLotTax, providedLotTax, readLotTax, sealLotTax, type LotTax } from "@/lib/server/lotTaxStore";
import { ownerData, ownerInput } from "@/lib/server/owner";
import { safeRoute } from "@/lib/server/readError";
import { NO_KEY } from "@/lib/server/taxAuth";

// Colonne lotTaxEnc (migration 20261225010000_lot_tax_encrypted) absente du client Prisma non régénéré.
const table = () => prisma.transaction as any;

const schema = z.object({
  date: z.string().max(40).optional(),
  ticker: z.string().min(1).max(40).optional(),
  label: z.string().max(200).optional(),
  type: z.enum(["achat", "vente"]).optional(),
  quantity: z.number().optional(),
  unitPrice: z.number().min(0).optional(),
  currency: z.string().max(10).optional(),
  sector: z.string().max(200).optional(),
  fees: z.number().min(0).optional(),
  tob: z.number().min(0).optional(),
  otherTaxes: z.number().min(0).optional(),
  reyndersTax: z.number().min(0).optional(),
  cgtWithheld: z.number().min(0).optional(),
  ownerId: z.string().max(64).nullable().optional(), // compte à deux : membre, ou null = au couple
  ...lotFields,
});

// PATCH /api/investments/:id -> modifier une transaction (achat ou vente)
async function patchHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const existing = await table().findUnique({ where: { id: params.id } });
  if (!existing || existing.userId !== userId) {
    return NextResponse.json({ error: "Transaction introuvable" }, { status: 404 });
  }

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;
  const owner = ownerInput(auth, d.ownerId); if (owner instanceof NextResponse) return owner;
  const problem = lotProblem({ type: d.type ?? existing.type, acquisitionType: d.acquisitionType ?? existing.acquisitionType,
    fmvAtAcquisition: d.fmvAtAcquisition !== undefined ? d.fmvAtAcquisition : existing.fmvAtAcquisition, date: d.date ?? existing.date.toISOString() });
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  // Données fiscales de paie : valeurs actuelles (déchiffrées) fusionnées avec celles fournies, puis
  // rechiffrées ensemble ; jamais écrites en clair (refus sans clé, comme le profil fiscal)
  // Lot de l'autre membre : ses données de paie ne sont ni lues ni modifiées
  const hidden = !!auth.couple && existing.ownerId !== auth.actorId;
  const provided = hidden ? null : providedLotTax(d);
  let tax: LotTax;
  try {
    tax = provided && Object.keys(provided).length === 3 ? (provided as LotTax) : { ...readLotTax(existing), ...provided };
  } catch (err) {
    if (err instanceof LotTaxUnreadable) return err.noKey ? NO_KEY() : NextResponse.json({ error: LOT_TAX_UNREADABLE_MSG }, { status: 500 });
    throw err;
  }
  if (provided && lotTaxNeedsKey(tax) && !encryptionAvailable()) return NO_KEY();
  // Changer le propriétaire d'un lot en montrerait les données de paie : réservé à la personne concernée
  if (hidden && existing.ownerId && owner !== undefined && owner !== existing.ownerId && lotTaxNeedsKey(tax)) return NextResponse.json({ error: "Lot avec des données de paie : seul son propriétaire peut le changer de main." }, { status: 403 });

  const quantity = d.quantity ?? existing.quantity;
  const unitPrice = d.unitPrice ?? existing.unitPrice;

  // Date ou devise modifiée : le taux BCE du jour de l'opération est recalculé (null si indisponible, jamais l'ancien)
  const fxChanged = (d.date !== undefined && d.date.slice(0, 10) !== fxDay(existing.date)) || (d.currency !== undefined && d.currency.toUpperCase() !== existing.currency);
  const fxRateToEur = fxChanged ? await fetchEcbRateToEur(d.currency ?? existing.currency, fxDay(d.date ?? existing.date)) : undefined;

  const updated = await table().update({
    where: { id: params.id },
    data: { ...ownerData(owner),
      ...(fxRateToEur !== undefined ? ({ fxRateToEur } as {}) : {}),
      ...(d.date !== undefined ? { date: new Date(d.date) } : {}),
      ...(d.ticker !== undefined ? { ticker: d.ticker.toUpperCase() } : {}),
      ...(d.label !== undefined ? { label: d.label } : {}),
      ...(d.type !== undefined ? { type: d.type } : {}),
      ...(d.quantity !== undefined ? { quantity: d.quantity } : {}),
      ...(d.unitPrice !== undefined ? { unitPrice: d.unitPrice } : {}),
      ...(d.currency !== undefined ? { currency: d.currency.toUpperCase() } : {}),
      ...(d.sector !== undefined ? { sector: d.sector } : {}),
      ...(d.fees !== undefined ? { fees: d.fees } : {}),
      ...(d.tob !== undefined ? { tob: d.tob } : {}),
      ...(d.otherTaxes !== undefined ? { otherTaxes: d.otherTaxes } : {}),
      ...(d.reyndersTax !== undefined ? { reyndersTax: d.reyndersTax } : {}),
      ...(d.cgtWithheld !== undefined ? { cgtWithheld: d.cgtWithheld } : {}),
      ...lotData(d),
      ...(provided ? sealLotTax(userId, tax) : {}),
      amount: quantity * unitPrice,
    },
  });
  if (d.acquisitionType && EMPLOYER_ACQ.has(d.acquisitionType) && updated.instrumentId) await prisma.instrument.update({ where: { id: updated.instrumentId }, data: { isEmployer: true } });

  return NextResponse.json(openLotTax(updated, hidden ? { taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null } : tax));
}

// DELETE /api/investments/:id -> supprimer une transaction
async function deleteHandler(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const existing = await prisma.transaction.findUnique({ where: { id: params.id } });
  if (!existing || existing.userId !== userId) {
    return NextResponse.json({ error: "Transaction introuvable" }, { status: 404 });
  }

  await prisma.transaction.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
export const PATCH = safeRoute("/api/investments/[id] PATCH", patchHandler);
export const DELETE = safeRoute("/api/investments/[id] DELETE", deleteHandler);
