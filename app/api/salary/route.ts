import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { encrypt, decrypt } from "@/lib/server/crypto";
import { safeGet, safeRoute } from "@/lib/server/readError";
import { NO_KEY, yearOf, encryptionAvailable } from "@/lib/server/taxAuth";
import { ledgerSchema } from "@/lib/tax/salarySchema";

// Salaire mensuel (document chiffré, personnel ; seul le cumul annuel sort, avec l'accord des deux : lib/server/taxSharing). GET ?annee=2026
async function getHandler(req: Request) {
  const u = await requireUser({ personal: true }); if (u instanceof NextResponse) return u;
  const year = yearOf(new URL(req.url).searchParams.get("annee"));
  if (!year) return NextResponse.json({ error: "Année invalide" }, { status: 400 });
  if (!encryptionAvailable()) return NextResponse.json({ ledger: null, encryption: false });
  const row = await prisma.salaryLedger.findUnique({ where: { userId_incomeYear: { userId: u.userId, incomeYear: year } } });
  if (!row) return NextResponse.json({ ledger: null, encryption: true });
  const parsed = ledgerSchema.safeParse(JSON.parse(decrypt(row.dataEnc) ?? "null"));
  return NextResponse.json({ ledger: parsed.success ? parsed.data : null, invalid: !parsed.success, encryption: true, updatedAt: row.updatedAt });
}
async function putHandler(req: Request) {
  const u = await requireUser({ personal: true }); if (u instanceof NextResponse) return u;
  if (!encryptionAvailable()) return NO_KEY();
  const body = await req.json().catch(() => null);
  const year = yearOf(String(body?.incomeYear ?? ""));
  const p = ledgerSchema.safeParse(body?.ledger);
  if (!year || !p.success) return NextResponse.json({ error: p.success ? "Année invalide" : "Données de salaire invalides" }, { status: 400 });
  const dataEnc = encrypt(JSON.stringify(p.data))!;
  const row = await prisma.salaryLedger.upsert({ where: { userId_incomeYear: { userId: u.userId, incomeYear: year } }, update: { dataEnc }, create: { userId: u.userId, incomeYear: year, dataEnc } });
  return NextResponse.json({ updatedAt: row.updatedAt });
}
async function deleteHandler(req: Request) {
  const u = await requireUser({ personal: true }); if (u instanceof NextResponse) return u;
  const year = yearOf(new URL(req.url).searchParams.get("annee"));
  if (!year) return NextResponse.json({ error: "Année invalide" }, { status: 400 });
  await prisma.salaryLedger.deleteMany({ where: { userId: u.userId, incomeYear: year } });
  return NextResponse.json({ ok: true });
}

export const GET = safeGet("/api/salary", getHandler);
export const PUT = safeRoute("/api/salary PUT", putHandler);
export const DELETE = safeRoute("/api/salary DELETE", deleteHandler);
