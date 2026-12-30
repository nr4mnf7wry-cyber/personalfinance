import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { encrypt, decrypt } from "@/lib/server/crypto";
import { safeGet, safeRoute } from "@/lib/server/readError";
import { NO_KEY, yearOf, encryptionAvailable } from "@/lib/server/taxAuth";
import { profileSchema } from "@/lib/tax/profile";

// Profil fiscal (document chiffré). GET ?annee=2026 → { profile | null, updatedAt, encryption }
async function getHandler(req: Request) {
  const u = await requireUser({ personal: true }); if (u instanceof NextResponse) return u;
  const year = yearOf(new URL(req.url).searchParams.get("annee"));
  if (!year) return NextResponse.json({ error: "Année invalide" }, { status: 400 });
  if (!encryptionAvailable()) return NextResponse.json({ profile: null, updatedAt: null, encryption: false });
  const row = await prisma.taxProfile.findUnique({ where: { userId_incomeYear: { userId: u.userId, incomeYear: year } } });
  if (!row) return NextResponse.json({ profile: null, updatedAt: null, encryption: true });
  const parsed = profileSchema.safeParse(JSON.parse(decrypt(row.dataEnc) ?? "null"));
  return NextResponse.json({ profile: parsed.success ? parsed.data : null, invalid: !parsed.success, updatedAt: row.updatedAt, encryption: true });
}

async function putHandler(req: Request) {
  const u = await requireUser({ personal: true }); if (u instanceof NextResponse) return u;
  if (!encryptionAvailable()) return NO_KEY();
  const body = await req.json().catch(() => null);
  const year = yearOf(String(body?.incomeYear ?? ""));
  const p = profileSchema.safeParse(body?.profile);
  if (!year || !p.success) return NextResponse.json({ error: p.success ? "Année invalide" : `Profil invalide : ${p.error.issues[0].path.join(".")} — ${p.error.issues[0].message}` }, { status: 400 });
  const dataEnc = encrypt(JSON.stringify(p.data))!;
  const row = await prisma.taxProfile.upsert({ where: { userId_incomeYear: { userId: u.userId, incomeYear: year } }, update: { dataEnc }, create: { userId: u.userId, incomeYear: year, dataEnc } });
  return NextResponse.json({ updatedAt: row.updatedAt });
}

// Suppression du profil de l'année (données fiscales effaçables à tout moment)
async function deleteHandler(req: Request) {
  const u = await requireUser({ personal: true }); if (u instanceof NextResponse) return u;
  const year = yearOf(new URL(req.url).searchParams.get("annee"));
  if (!year) return NextResponse.json({ error: "Année invalide" }, { status: 400 });
  await prisma.taxProfile.deleteMany({ where: { userId: u.userId, incomeYear: year } });
  await prisma.taxCalculationRun.deleteMany({ where: { userId: u.userId, incomeYear: year } });
  return NextResponse.json({ ok: true });
}

export const GET = safeGet("/api/tax/profile", getHandler);
export const PUT = safeRoute("/api/tax/profile PUT", putHandler);
export const DELETE = safeRoute("/api/tax/profile DELETE", deleteHandler);
