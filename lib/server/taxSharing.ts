// Impôts à deux : l'accord de chacun, lu et vérifié ici seulement. Sans les DEUX accords, rien de la fiche de l'un n'est
// envoyé à l'autre ; un accord retiré ferme tout de suite l'accès et efface les calculs communs.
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
