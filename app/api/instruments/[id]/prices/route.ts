import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// Saisie manuelle d'une VNI ou de la valeur d'un relevé (assurance épargne-pension)
const schema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  price: z.number().positive(),
  currency: z.string().length(3).optional(),
  source: z.enum(["manual", "statement"]).default("manual"),
});

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const inst = await prisma.instrument.findUnique({ where: { id: params.id } });
  if (!inst || inst.userId !== (session.user as any).id) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const d = parsed.data;
  if (new Date(d.date) > new Date()) return NextResponse.json({ error: "La date ne peut pas être dans le futur." }, { status: 400 });
  const date = new Date(d.date + "T00:00:00Z");
  const p = await prisma.priceHistory.upsert({
    where: { instrumentId_date_source: { instrumentId: inst.id, date, source: d.source } },
    update: { price: d.price, currency: (d.currency ?? inst.currency).toUpperCase() },
    create: { instrumentId: inst.id, date, price: d.price, currency: (d.currency ?? inst.currency).toUpperCase(), source: d.source },
  });
  return NextResponse.json(p, { status: 201 });
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const inst = await prisma.instrument.findUnique({ where: { id: params.id } });
  if (!inst || inst.userId !== (session.user as any).id) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const { searchParams } = new URL(req.url);
  const date = searchParams.get("date");
  if (!date) return NextResponse.json({ error: "date requise" }, { status: 400 });
  await prisma.priceHistory.deleteMany({ where: { instrumentId: inst.id, date: new Date(date + "T00:00:00Z"), source: { in: ["manual", "statement"] } } });
  return NextResponse.json({ ok: true });
}
