import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { readFailed, safeRoute } from "@/lib/server/readError";

// GET /api/private-investments -> liste avec leur historique de valorisation
export async function GET() {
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
  amountInvested: z.number(),
  currency: z.string().max(10).optional(),
  startDate: z.string().max(40),
  expectedReturnPct: z.number().nullable().optional(),
  notes: z.string().max(2000).optional(),
});

// POST /api/private-investments -> créer un investissement non coté
// (crée automatiquement une première valorisation = montant investi, à date de début)
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;

  const investment = await prisma.privateInvestment.create({
    data: {
      userId,
      name: d.name,
      amountInvested: d.amountInvested,
      currency: d.currency?.toUpperCase() || "EUR",
      startDate: new Date(d.startDate),
      expectedReturnPct: d.expectedReturnPct ?? null,
      notes: d.notes,
      valuations: {
        create: [{ date: new Date(d.startDate), estimatedValue: d.amountInvested, note: "Valeur initiale" }],
      },
    },
    include: { valuations: true },
  });

  return NextResponse.json(investment, { status: 201 });
}
export const POST = safeRoute("/api/private-investments POST", postHandler);
