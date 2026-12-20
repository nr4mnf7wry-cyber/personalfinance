import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const list = await prisma.monthlyReview.findMany({ where: { userId: (session.user as any).id }, orderBy: [{ year: "desc" }, { month: "desc" }] }).catch(() => []);
  return NextResponse.json(list);
}

const line = z.object({ text: z.string().max(400), trace: z.string().max(400), tone: z.enum(["positive", "negative", "neutral"]).optional() });
const schema = z.object({
  year: z.number().int().min(2000).max(2100), month: z.number().int().min(1).max(12),
  content: z.object({ year: z.number(), month: z.number(), generatedAt: z.string(), sections: z.array(z.object({ title: z.string().max(80), lines: z.array(line).max(20) })).max(10) }),
  replace: z.boolean().default(false),
});

// Archive une revue ; une revue existante n'est remplacée que sur demande explicite (version + 1)
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const userId = (session.user as any).id;
  const p = schema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Revue invalide" }, { status: 400 });
  const { year, month, content, replace } = p.data;
  const existing = await prisma.monthlyReview.findUnique({ where: { userId_year_month: { userId, year, month } } });
  if (existing && !replace) return NextResponse.json(existing);
  const saved = existing
    ? await prisma.monthlyReview.update({ where: { id: existing.id }, data: { content, version: existing.version + 1 } })
    : await prisma.monthlyReview.create({ data: { userId, year, month, content } });
  return NextResponse.json(saved, { status: existing ? 200 : 201 });
}
