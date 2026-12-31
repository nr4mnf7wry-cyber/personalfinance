import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prismaBase } from "@/lib/prisma";
import { decrypt } from "@/lib/server/crypto";
import { openInterest } from "@/lib/server/interestStore";
import { safeGet, safeRoute } from "@/lib/server/readError";
import { NO_KEY, encryptionAvailable, yearOf } from "@/lib/server/taxAuth";
import { requireCouple, viewOf, type TaxSharing } from "@/lib/server/taxSharing";
import type { TaxShare } from "@/lib/tax/couple";
import type { TaxParam } from "@/lib/tax/params";
import { profileSchema } from "@/lib/tax/profile";
import { profileFromSalary } from "@/lib/tax/salary";
import { ledgerSchema } from "@/lib/tax/salarySchema";

// GET /api/tax/couple?annee=2026 → les deux fiches, seulement avec l'accord des deux. De l'autre personne : son profil fiscal,
// le CUMUL annuel de ses fiches de paie (jamais le détail par mois) et ses intérêts sans le nom des banques.
async function getHandler(req: Request) {
  const c = await requireCouple({ agreed: true }); if (c instanceof NextResponse) return c;
  const year = yearOf(new URL(req.url).searchParams.get("annee")); if (!year) return NextResponse.json({ error: "Année invalide" }, { status: 400 });
  if (!encryptionAvailable()) return NO_KEY();
  const ids = c.members.map((m) => m.id); const where = { userId: { in: ids }, incomeYear: year };
  const [profiles, ledgers, interest, params] = await Promise.all([prismaBase.taxProfile.findMany({ where }), prismaBase.salaryLedger.findMany({ where }), prismaBase.interestIncome.findMany({ where }), prismaBase.taxParameter.findMany({ where: { incomeYear: { in: [year, year - 1] } } })]);
  const unreadable = (what: string, id: string) => NextResponse.json({ error: `${what} de ${c.members.find((m) => m.id === id)?.name ?? "votre partenaire"} illisible` }, { status: 500 });
  const out: TaxShare[] = [];
  for (const m of c.members) {
    const p = profiles.find((x) => x.userId === m.id), l = ledgers.find((x) => x.userId === m.id);
    const profile = p ? profileSchema.safeParse(JSON.parse(decrypt(p.dataEnc) ?? "null")) : null; if (profile && !profile.success) return unreadable("Profil fiscal", m.id);
    const ledger = l ? ledgerSchema.safeParse(JSON.parse(decrypt(l.dataEnc) ?? "null")) : null; if (ledger && !ledger.success) return unreadable("Salaire", m.id);
    const lines = interest.filter((x) => x.userId === m.id).map((x) => openInterest(x as any)); if (lines.some((x) => !x)) return unreadable("Intérêts", m.id);
    const sum = (person: number) => (ledger?.data ? profileFromSalary(ledger.data.lines, params as unknown as TaxParam[], year, person) : null);
    out.push({ id: m.id, name: m.name, profile: profile?.data ?? null, salary: sum(0), partnerSalary: sum(1), interest: lines.map((x) => ({ incomeYear: x!.incomeYear, isRegulated: x!.isRegulated, holder: x!.holder, grossInterest: x!.grossInterest, withholdingTax: x!.withholdingTax })) as TaxShare["interest"] });
  }
  return NextResponse.json({ shares: out });
}

const schema = z.discriminatedUnion("action", [z.object({ action: z.literal("agree") }), z.object({ action: z.literal("withdraw") }), z.object({ action: z.literal("mode"), mode: z.enum(["joint", "separate"]).nullable() })]);
// POST { action } → « agree » : la personne connectée donne SON accord ; « withdraw » : elle le retire ; « mode » : calcul retenu par le couple
async function postHandler(req: Request) {
  const c = await requireCouple(); if (c instanceof NextResponse) return c;
  const p = schema.safeParse(await req.json().catch(() => null)); if (!p.success) return NextResponse.json({ error: "Demande invalide" }, { status: 400 });
  const me = c.auth.actorId; const d = p.data; const space = c.auth.userId;
  const next = await prismaBase.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Household" WHERE id = ${c.household.id} FOR UPDATE`; // les deux répondent en même temps
    const cur = ((await tx.household.findUnique({ where: { id: c.household.id }, select: { taxSharing: true } }))?.taxSharing ?? null) as TaxSharing | null; const s: TaxSharing = { agreed: { ...(cur?.agreed ?? {}) }, mode: cur?.mode ?? null };
    if (d.action === "mode") { if (viewOf(cur, c.members).agreed.length < 2) return null; s.mode = d.mode; }
    else if (d.action === "agree") s.agreed[me] = s.agreed[me] ?? new Date().toISOString();
    else { delete s.agreed[me]; s.mode = null; await tx.taxCalculationRun.deleteMany({ where: { userId: space } }); }
    await tx.household.update({ where: { id: c.household.id }, data: { taxSharing: Object.keys(s.agreed).length ? s : Prisma.DbNull } });
    const changed = d.action === "agree" ? !cur?.agreed?.[me] : d.action === "withdraw" ? !!cur?.agreed?.[me] : false;
    if (changed) await tx.changeLog.create({ data: { userId: space, actorId: me, model: "Household", action: "update", label: "Impôts à deux", changes: [{ f: "Accord", from: null, to: d.action === "agree" ? "donné" : "retiré", t: "text" }] } });
    return s;
  });
  if (!next) return NextResponse.json({ error: "Impôts à deux : il faut l'accord de chacun", code: "NOT_AGREED" }, { status: 403 });
  return NextResponse.json({ tax: viewOf(next, c.members) });
}
export const GET = safeGet("/api/tax/couple", getHandler);
export const POST = safeRoute("/api/tax/couple POST", postHandler);
