import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const list = await prisma.interestIncome.findMany({ where: { userId: (session.user as any).id }, orderBy: [{ incomeYear: "desc" }, { institution: "asc" }] }).catch(() => []);
  return NextResponse.json(list);
}

const schema = z.object({
  incomeYear: z.number().int().min(2000).max(2100),
  institution: z.string().min(1).max(80),
  accountLabel: z.string().max(80).optional().nullable(),
  isRegulated: z.boolean().default(true),
  holder: z.string().min(1).max(60).default("Moi"),
  grossInterest: z.number().min(0),
  withholdingTax: z.number().min(0).default(0),
});

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const created = await prisma.interestIncome.create({ data: { ...parsed.data, userId: (session.user as any).id } });
  return NextResponse.json(created, { status: 201 });
}
