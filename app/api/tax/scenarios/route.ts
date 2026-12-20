import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { encrypt, decrypt } from "@/lib/server/crypto";
import { NO_KEY, yearOf, encryptionAvailable } from "@/lib/server/taxAuth";
import { scenarioSchema } from "@/lib/tax/scenarios";

export async function GET(req: Request) {
  const u = await requireUser(); if (u instanceof NextResponse) return u;
  const year = yearOf(new URL(req.url).searchParams.get("annee"));
  if (!year) return NextResponse.json({ error: "Année invalide" }, { status: 400 });
  if (!encryptionAvailable()) return NextResponse.json([]);
  const rows = await prisma.taxScenario.findMany({ where: { userId: u.userId, incomeYear: year }, orderBy: { createdAt: "asc" } });
  return NextResponse.json(rows.map((r) => ({ id: r.id, name: r.name, scenario: JSON.parse(decrypt(r.overridesEnc) ?? "null") })));
}

const body = z.object({ incomeYear: z.number().int(), name: z.string().trim().min(1).max(60), scenario: scenarioSchema });
export async function POST(req: Request) {
  const u = await requireUser(); if (u instanceof NextResponse) return u;
  if (!encryptionAvailable()) return NO_KEY();
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const count = await prisma.taxScenario.count({ where: { userId: u.userId, incomeYear: p.data.incomeYear } });
  if (count >= 10) return NextResponse.json({ error: "10 scénarios maximum par année." }, { status: 400 });
  const r = await prisma.taxScenario.create({ data: { userId: u.userId, incomeYear: p.data.incomeYear, name: p.data.name, overridesEnc: encrypt(JSON.stringify(p.data.scenario))! } });
  return NextResponse.json({ id: r.id }, { status: 201 });
}
