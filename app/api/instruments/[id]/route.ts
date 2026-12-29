import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeRoute } from "@/lib/server/readError";

const schema = z.object({
  name: z.string().min(1).max(120).optional(),
  isin: z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/, "ISIN invalide").nullable().optional(),
  type: z.enum(["share", "etf", "fund", "pension_fund", "pension_insurance", "bond", "cash", "unclassified"]).optional(),
  currency: z.string().length(3).optional(),
  priceSource: z.enum(["market", "eodhd", "manual"]).optional(),
  priceFrequency: z.enum(["live", "daily", "manual"]).optional(),
  ter: z.number().min(0).max(10).nullable().optional(),
  assetClass: z.string().max(30).nullable().optional(),
  region: z.string().max(40).nullable().optional(),
  sector: z.string().max(40).nullable().optional(),
  isPensionSavings: z.boolean().optional(),
  tobClass: z.enum(["low", "mid", "high", "none"]).nullable().optional(),
  reyndersApplicable: z.boolean().optional(),
  // action de l'employeur (allocation à part, concentration) ; identification des lots vendus
  isEmployer: z.boolean().optional(),
  lotMethod: z.enum(["fifo", "lifo"]).optional(),
}).strict();

async function own(id: string, userId: string) {
  const i = await prisma.instrument.findUnique({ where: { id } });
  return i && i.userId === userId ? i : null;
}

async function patchHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  if (!(await own(params.id, auth.userId))) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const d = parsed.data;
  try {
    const u = await prisma.instrument.update({ where: { id: params.id }, data: { ...d, ...(d.currency ? { currency: d.currency.toUpperCase() } : {}) } });
    return NextResponse.json(u);
  } catch (e: any) {
    if (e?.code === "P2002") return NextResponse.json({ error: "Cet ISIN est déjà utilisé par un autre instrument." }, { status: 409 });
    return NextResponse.json({ error: "Modification impossible" }, { status: 500 });
  }
}
export const PATCH = safeRoute("/api/instruments/[id] PATCH", patchHandler);
