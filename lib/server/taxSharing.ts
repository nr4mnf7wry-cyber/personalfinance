// Impôts à deux : l'accord de chacun, lu et vérifié ici seulement. Sans les DEUX accords, rien de la fiche de l'un n'est
// envoyé à l'autre ; un accord retiré ferme tout de suite l'accès et efface les calculs communs.
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import type { TaxSharingView } from "@/lib/couple/client";
import type { Member } from "@/lib/couple/names";
import { prismaBase } from "@/lib/prisma";
import { requireUser, type Auth } from "@/lib/server/api";
import type { TaxMode } from "@/lib/tax/couple";

export type TaxSharing = { agreed: Record<string, string>; mode?: TaxMode | null };
export const viewOf = (raw: unknown, members: Member[]): TaxSharingView => { const s = raw as TaxSharing | null; const agreed = members.map((m) => m.id).filter((id) => !!s?.agreed?.[id]); return { agreed, mode: agreed.length === members.length ? s?.mode ?? null : null }; };
export const bothAgreed = (raw: unknown, members: Member[]) => members.length === 2 && viewOf(raw, members).agreed.length === 2;

type Couple = { auth: Auth; members: Member[]; household: { id: string; taxSharing: unknown } };
/** Compte à deux de la personne connectée. `agreed` : seulement si les deux ont donné leur accord, sinon 403. */
export async function requireCouple(opts: { agreed?: boolean } = {}): Promise<Couple | NextResponse> {
  const auth = await requireUser({ anyView: true }); if (auth instanceof NextResponse) return auth;
  if (!auth.couple) return NextResponse.json({ error: "Vous n'avez pas de compte à deux" }, { status: 409 });
  const h = await prismaBase.household.findFirst({ where: { spaceUserId: auth.userId, members: { some: { id: auth.actorId } } }, select: { id: true, taxSharing: true } });
  if (!h) return NextResponse.json({ error: "Vous n'avez pas de compte à deux" }, { status: 409 });
  if (opts.agreed && !bothAgreed(h.taxSharing, auth.couple)) return NextResponse.json({ error: "Impôts à deux : il faut l'accord de chacun", code: "NOT_AGREED" }, { status: 403 });
  return { auth, members: auth.couple, household: h };
}

export type SharingAnswer = { action: "agree" } | { action: "withdraw" } | { action: "mode"; mode: TaxMode | null };
/** Réponse de la personne connectée : elle ne donne et ne retire que SON accord. null = calcul choisi sans les deux accords. */
export async function answerSharing({ auth, members, household }: Couple, d: SharingAnswer): Promise<TaxSharing | null> {
  const me = auth.actorId, space = auth.userId;
  return prismaBase.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Household" WHERE id = ${household.id} FOR UPDATE`; // les deux répondent en même temps
    const cur = ((await tx.household.findUnique({ where: { id: household.id }, select: { taxSharing: true } }))?.taxSharing ?? null) as TaxSharing | null; const s: TaxSharing = { agreed: { ...(cur?.agreed ?? {}) }, mode: cur?.mode ?? null };
    if (d.action === "mode") { if (!bothAgreed(cur, members)) return null; s.mode = d.mode; }
    else if (d.action === "agree") s.agreed[me] = s.agreed[me] ?? new Date().toISOString();
    else { delete s.agreed[me]; s.mode = null; await tx.taxCalculationRun.deleteMany({ where: { userId: space } }); }
    await tx.household.update({ where: { id: household.id }, data: { taxSharing: Object.keys(s.agreed).length ? s : Prisma.DbNull } });
    const changed = d.action === "agree" ? !cur?.agreed?.[me] : d.action === "withdraw" ? !!cur?.agreed?.[me] : false;
    if (changed) await tx.changeLog.create({ data: { userId: space, actorId: me, model: "Household", action: "update", label: "Impôts à deux", changes: [{ f: "Accord", from: null, to: d.action === "agree" ? "donné" : "retiré", t: "text" }] } });
    return s;
  });
}
