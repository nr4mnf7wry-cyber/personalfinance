import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { readFailed, safeGet, safeRoute } from "@/lib/server/readError";

// GET /api/balances?year=2025            -> tous les soldes de l'année
// GET /api/balances?year=2025&month=6    -> le solde de ce mois précis
async function getHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const { searchParams } = new URL(req.url);
  const year = searchParams.get("year");
  const month = searchParams.get("month");

  try {
    const balances = await prisma.monthBalance.findMany({
      where: {
        userId,
        ...(year ? { year: Number(year) } : {}),
        ...(month ? { month: Number(month) } : {}),
      },
    });
    return NextResponse.json(balances);
  } catch (err) {
    return readFailed("/api/balances", err, "Lecture des soldes impossible.");
  }
}

const schema = z.object({
  year: z.number(),
  month: z.number().min(1).max(12),
  startBalance: z.number().nullable().optional(),
  endBalance: z.number().nullable().optional(),
  // Soldes de fin de mois par compte : le solde total (endBalance) devient leur somme
  accountBalances: z.record(z.string(), z.number().finite()).optional(),
  confirm: z.boolean().optional(),
});

// POST /api/balances -> upsert du solde début/fin pour un mois
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const { year, month, startBalance, accountBalances, confirm } = parsed.data;
  let endBalance = parsed.data.endBalance;
  if (accountBalances) {
    const mine = new Set((await prisma.bankAccount.findMany({ where: { userId }, select: { id: true } })).map((a) => a.id));
    if (Object.keys(accountBalances).some((k) => !mine.has(k))) return NextResponse.json({ error: "Compte introuvable" }, { status: 404 });
    endBalance = Math.round(Object.values(accountBalances).reduce((a, b) => a + b, 0) * 100) / 100;
  }

  const balance = await prisma.monthBalance.upsert({
    where: { userId_year_month: { userId, year, month } },
    update: {
      ...(startBalance !== undefined ? { startBalance } : {}),
      ...(endBalance !== undefined ? { endBalance } : {}),
      ...(accountBalances ? { accountBalances } : {}),
      ...(confirm ? { confirmedAt: new Date() } : {}),
    },
    create: { userId, year, month, startBalance: startBalance ?? null, endBalance: endBalance ?? null, accountBalances: accountBalances ?? undefined, confirmedAt: confirm ? new Date() : null },
  });

  return NextResponse.json(balance);
}
export const POST = safeRoute("/api/balances POST", postHandler);
export const GET = safeGet("/api/balances", getHandler);
