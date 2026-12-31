import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { PREVIEW_HEADER, requireUser } from "@/lib/server/api";
import { encrypt, decrypt } from "@/lib/server/crypto";
import { safeGet, safeRoute } from "@/lib/server/readError";
import { NO_KEY, yearOf, encryptionAvailable } from "@/lib/server/taxAuth";
import { requireCouple } from "@/lib/server/taxSharing";

// Historique des calculs : on ne garde que les 20 derniers par année. Aucun montant en clair.
const runSchema = z.object({
  incomeYear: z.number().int(), inputHash: z.string().max(40),
  summary: z.object({ lines: z.array(z.object({ id: z.string().max(40), label: z.string().max(200), amount: z.number().nullable() })).max(400), result: z.number(), totalBurden: z.number(), complete: z.boolean().optional(), people: z.record(z.string().max(64), z.number()).optional() }),
  changes: z.array(z.object({ label: z.string().max(200), before: z.number().nullable(), after: z.number().nullable(), delta: z.number() })).max(20),
});

/** Compte du calcul : le sien, ou (`?deux=1`) celui du couple, seulement avec l'accord des deux. */
async function holder(req: Request): Promise<{ userId: string } | NextResponse> {
  if (new URL(req.url).searchParams.get("deux") !== "1") return requireUser({ personal: true });
  const c = await requireCouple({ agreed: true }); return c instanceof NextResponse ? c : { userId: c.auth.userId };
}

async function getHandler(req: Request) {
  const u = await holder(req);
  if (u instanceof NextResponse) return u.status === 403 || req.headers.get(PREVIEW_HEADER) ? NextResponse.json({ last: null, agreed: false }) : u; // pas d'accord, ou simple aperçu : le plan le signale
  const year = yearOf(new URL(req.url).searchParams.get("annee"));
  if (!year) return NextResponse.json({ error: "Année invalide" }, { status: 400 });
  if (!encryptionAvailable()) return NextResponse.json({ last: null });
  const row = await prisma.taxCalculationRun.findFirst({ where: { userId: u.userId, incomeYear: year }, orderBy: { createdAt: "desc" } });
  if (!row) return NextResponse.json({ last: null });
  const data = JSON.parse(decrypt(row.resultEnc) ?? "null");
  return NextResponse.json({ last: { inputHash: row.inputHash, createdAt: row.createdAt, ...data } });
}

async function postHandler(req: Request) {
  const u = await holder(req); if (u instanceof NextResponse) return u;
  if (!encryptionAvailable()) return NO_KEY();
  const p = runSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Calcul invalide" }, { status: 400 });
  const last = await prisma.taxCalculationRun.findFirst({ where: { userId: u.userId, incomeYear: p.data.incomeYear }, orderBy: { createdAt: "desc" } });
  if (last?.inputHash === p.data.inputHash) return NextResponse.json({ createdAt: last.createdAt, unchanged: true });
  const row = await prisma.taxCalculationRun.create({ data: { userId: u.userId, incomeYear: p.data.incomeYear, inputHash: p.data.inputHash, resultEnc: encrypt(JSON.stringify({ summary: p.data.summary, changes: p.data.changes }))! } });
  const old = await prisma.taxCalculationRun.findMany({ where: { userId: u.userId, incomeYear: p.data.incomeYear }, orderBy: { createdAt: "desc" }, skip: 20, select: { id: true } });
  if (old.length) await prisma.taxCalculationRun.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return NextResponse.json({ createdAt: row.createdAt });
}

export const GET = safeGet("/api/tax/runs", getHandler);
export const POST = safeRoute("/api/tax/runs POST", postHandler);
