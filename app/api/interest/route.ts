import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { readFailed } from "@/lib/server/readError";

export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    const list = await prisma.interestIncome.findMany({ where: { userId: auth.userId }, orderBy: [{ incomeYear: "desc" }, { institution: "asc" }] });
    return NextResponse.json(list);
  } catch (err) {
    return readFailed("/api/interest", err, "Lecture des intérêts impossible.");
  }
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
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const created = await prisma.interestIncome.create({ data: { ...parsed.data, userId: auth.userId } });
  return NextResponse.json(created, { status: 201 });
}
