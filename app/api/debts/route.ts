import { NextResponse } from "next/server";
import { z } from "zod";
import { computeLoanEndDate } from "@/lib/finance/loan";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { ownerData, ownerInput } from "@/lib/server/owner";
import { readFailed, safeGet, safeRoute, writeFailed } from "@/lib/server/readError";

async function getHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;

  try {
    const debts = await prisma.debt.findMany({
      where: { userId: auth.userId },
      include: { prepayments: { orderBy: { date: "desc" } } },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(debts);
  } catch (err) {
    return readFailed("/api/debts", err, "Lecture des dettes impossible.");
  }
}

const schema = z.object({
  name: z.string().min(1).max(200),
  type: z.enum(["car", "house", "personal", "real_estate_investment", "other"]),
  startDate: z.string().max(40),
  amount: z.number(),
  interestRatePct: z.number(),
  durationMonths: z.number().int().positive(),
  monthlyPayment: z.number(),
  notes: z.string().max(2000).optional(),
  assetId: z.string().max(60).nullable().optional(), // actif financé
  ownerId: z.string().max(64).nullable().optional(), // compte à deux : membre, ou null = au couple
});

// POST /api/debts -> crée la dette + une catégorie "fixes" liée (active jusqu'à la
// fin théorique du remboursement), pour que la mensualité apparaisse dans /input
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;
  const owner = ownerInput(auth, d.ownerId, true); if (owner instanceof NextResponse) return owner;
  if (d.assetId && !(await prisma.privateInvestment.findFirst({ where: { id: d.assetId, userId }, select: { id: true } }))) return NextResponse.json({ error: "Actif introuvable" }, { status: 404 });
  const startDate = new Date(d.startDate);
  const endDate = computeLoanEndDate(startDate, d.durationMonths);

  try {
    const category = await prisma.category.create({
      data: { userId, group: "fixes", name: d.name, expiresAt: endDate, defaultAmount: d.monthlyPayment },
    });

    const debt = await prisma.debt.create({
      data: {
        userId, ...ownerData(owner),
        name: d.name,
        type: d.type,
        startDate,
        amount: d.amount,
        interestRatePct: d.interestRatePct,
        durationMonths: d.durationMonths,
        monthlyPayment: d.monthlyPayment,
        notes: d.notes,
        assetId: d.assetId ?? null,
        linkedCategoryId: category.id,
      },
    });

    return NextResponse.json(debt, { status: 201 });
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json({ error: "Une catégorie de dépense fixe porte déjà ce nom" }, { status: 409 });
    }
    return writeFailed("/api/debts POST", err, "Erreur serveur");
  }
}
export const POST = safeRoute("/api/debts POST", postHandler);
export const GET = safeGet("/api/debts", getHandler);
