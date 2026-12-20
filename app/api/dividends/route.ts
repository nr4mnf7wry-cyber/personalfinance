import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const list = await prisma.dividend.findMany({ where: { userId: (session.user as any).id }, orderBy: { date: "desc" } }).catch(() => []);
  return NextResponse.json(list);
}

const schema = z.object({
  instrumentId: z.string().min(1),
  date: z.string(),
  gross: z.number().positive(),
  withholdingTax: z.number().min(0).default(0),
  currency: z.string().length(3).default("EUR"),
  note: z.string().max(200).optional(),
}).refine((d) => d.withholdingTax <= d.gross, { message: "Le précompte ne peut pas dépasser le montant brut." });

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const userId = (session.user as any).id;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const d = parsed.data;
  const inst = await prisma.instrument.findUnique({ where: { id: d.instrumentId } });
  if (!inst || inst.userId !== userId) return NextResponse.json({ error: "Instrument introuvable" }, { status: 404 });
  const created = await prisma.dividend.create({ data: { userId, instrumentId: d.instrumentId, date: new Date(d.date), gross: d.gross, withholdingTax: d.withholdingTax, net: Math.round((d.gross - d.withholdingTax) * 100) / 100, currency: d.currency.toUpperCase(), note: d.note } });
  return NextResponse.json(created, { status: 201 });
}
