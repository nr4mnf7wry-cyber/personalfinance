import { NextResponse } from "next/server";
import { z } from "zod";
import { ASSET_KINDS } from "@/lib/finance/assets";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { ownerData, ownerInput } from "@/lib/server/owner";
import { readFailed, safeGet, safeRoute } from "@/lib/server/readError";

// GET /api/private-investments -> liste avec leur historique de valorisation
async function getHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;

  try {
    const investments = await prisma.privateInvestment.findMany({
      where: { userId: auth.userId },
      include: { valuations: { orderBy: { date: "asc" } } },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(investments);
  } catch (err) {
    return readFailed("/api/private-investments", err, "Lecture des placements non cotés impossible.");
  }
}

const schema = z.object({
  name: z.string().min(1).max(200),
  amountInvested: z.number().finite().min(0),
  currency: z.string().max(10).optional(),
  startDate: z.string().max(40),
  kind: z.enum(ASSET_KINDS).optional(),
  evolutionPct: z.number().min(-90).max(100).nullable().optional(),
  ownershipPct: z.number().gt(0).max(100).optional(),
  estimate: z.object({ date: z.string().max(40), value: z.number().finite().min(0) }).nullable().optional(), // valeur aujourd'hui
  debtId: z.string().max(60).nullable().optional(), // prêt qui finance cet actif
  notes: z.string().max(2000).optional(),
  ownerId: z.string().max(64).nullable().optional(), // compte à deux : membre, ou null = au couple
});

// POST /api/private-investments -> créer un actif (prix et date d'achat, estimation éventuelle, prêt lié)
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;
  const owner = ownerInput(auth, d.ownerId, true); if (owner instanceof NextResponse) return owner;

  if (d.debtId && !(await prisma.debt.findFirst({ where: { id: d.debtId, userId }, select: { id: true } }))) return NextResponse.json({ error: "Prêt introuvable" }, { status: 404 });

  const investment = await prisma.privateInvestment.create({
    data: {
      userId, ...ownerData(owner),
      name: d.name,
      kind: d.kind ?? null,
      amountInvested: d.amountInvested,
      currency: d.currency?.toUpperCase() || "EUR",
      startDate: new Date(d.startDate),
      evolutionPct: d.evolutionPct ?? null,
      ownershipPct: d.ownershipPct ?? 100,
      notes: d.notes,
      ...(d.estimate ? { valuations: { create: [{ date: new Date(d.estimate.date), estimatedValue: d.estimate.value }] } } : {}),
      ...(d.debtId ? { loans: { connect: [{ id: d.debtId }] } } : {}),
    },
    include: { valuations: true },
  });

  return NextResponse.json(investment, { status: 201 });
}
export const POST = safeRoute("/api/private-investments POST", postHandler);
export const GET = safeGet("/api/private-investments", getHandler);
