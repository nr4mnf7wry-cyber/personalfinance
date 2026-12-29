import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeRoute } from "@/lib/server/readError";

const schema = z.object({
  date: z.string().max(40).optional(), // par défaut : maintenant
  estimatedValue: z.number(),
  note: z.string().max(2000).optional(),
});

// POST /api/private-investments/:id/valuations -> ajoute un point de réévaluation
async function postHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const investment = await prisma.privateInvestment.findUnique({ where: { id: params.id } });
  if (!investment || investment.userId !== userId) {
    return NextResponse.json({ error: "Investissement introuvable" }, { status: 404 });
  }

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;

  const valuation = await prisma.privateInvestmentValuation.create({
    data: {
      investmentId: params.id,
      date: d.date ? new Date(d.date) : new Date(),
      estimatedValue: d.estimatedValue,
      note: d.note,
    },
  });

  return NextResponse.json(valuation, { status: 201 });
}
export const POST = safeRoute("/api/private-investments/[id]/valuations POST", postHandler);
