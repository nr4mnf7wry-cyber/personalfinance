import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { readFailed, safeGet, safeRoute } from "@/lib/server/readError";

const INSTRUMENT_TYPES = ["share", "etf", "fund", "pension_fund", "pension_insurance", "bond", "cash", "unclassified"] as const;

async function getHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    const list = await prisma.instrument.findMany({ where: { userId: auth.userId }, orderBy: { name: "asc" } });
    return NextResponse.json(list);
  } catch (err) {
    return readFailed("/api/instruments", err, "Lecture des instruments impossible.");
  }
}

const isin = z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/, "ISIN invalide (ex : BE0123456789)");
const schema = z.object({
  name: z.string().min(1).max(120),
  isin: isin.optional().nullable(),
  ticker: z.string().max(30).optional().nullable(),
  type: z.enum(INSTRUMENT_TYPES),
  currency: z.string().length(3).default("EUR"),
  priceSource: z.enum(["market", "eodhd", "manual"]),
  priceFrequency: z.enum(["live", "daily", "manual"]),
  ter: z.number().min(0).max(10).optional().nullable(),
  assetClass: z.string().max(30).optional().nullable(),
  region: z.string().max(40).optional().nullable(),
  sector: z.string().max(40).optional().nullable(),
  isPensionSavings: z.boolean().default(false),
});

async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const d = parsed.data;
  try {
    const created = await prisma.instrument.create({ data: { ...d, userId: auth.userId, ticker: d.ticker?.toUpperCase() || null, currency: d.currency.toUpperCase() } });
    return NextResponse.json(created, { status: 201 });
  } catch (e: any) {
    if (e?.code === "P2002") return NextResponse.json({ error: "Un instrument avec ce ticker ou cet ISIN existe déjà." }, { status: 409 });
    return NextResponse.json({ error: "Création impossible" }, { status: 500 });
  }
}
export const POST = safeRoute("/api/instruments POST", postHandler);
export const GET = safeGet("/api/instruments", getHandler);
