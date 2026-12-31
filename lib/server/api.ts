import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import type { Member } from "@/lib/couple/names";
import { currentRequest } from "@/lib/server/context";
import { previewOf } from "@/lib/server/couplePreview";
import { spaceOf } from "@/lib/server/space";

export type Auth = {
  /** compte qui contient les données : celui de la personne, ou l'espace commun d'un compte à deux */
  userId: string; email: string | null;
  /** personne connectée */
  actorId: string;
  /** compte à deux : ses membres (null = compte seul) */
  couple: Member[] | null;
  /** membre dont on regarde les chiffres séparément */
  view: Member | null;
  /** compte à deux : premier mois commun (AAAA-MM) */
  from: string | null;
  /** aperçu d'une fusion prévue : copie à lire seulement ; ses cours sont ceux de ces titres d'origine (null : les siens) */
  preview?: { titles: Record<string, string[]> | null };
};
export const VIEW_HEADER = "x-view", SPACE_HEADER = "x-space", PREVIEW_HEADER = "x-preview";
const READ_ONLY = (name: string) => NextResponse.json({ error: `Vue de ${name} : passez sur « À deux » pour modifier.` }, { status: 409 });

const CHANGED = () => NextResponse.json({ error: "Le compte vient de changer. Vérifiez, puis recommencez." }, { status: 409 });

/**
 * Utilisateur connecté, ou réponse 401 à renvoyer telle quelle. Seul point d'authentification des routes API.
 *  • `personal` : données strictement personnelles (fiscalité, fiches de paie, foyer) — jamais l'espace commun.
 *  • Une vue séparée se consulte : une écriture y est refusée, sauf `anyView` (cours, taux : sans montant saisi).
 */
export async function requireUser(opts: { personal?: boolean; anyView?: boolean } = {}): Promise<Auth | NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const actorId = (session.user as { id: string }).id, email = session.user.email ?? null;
  if (opts.personal) return { userId: actorId, email, actorId, couple: null, view: null, from: null };
  const st = currentRequest(); const method = st?.req?.method ?? "GET"; const write = method !== "GET" && method !== "HEAD";
  // Aperçu d'une fusion prévue plus tard : la copie des deux comptes, à lire seulement
  const shown = st?.req?.headers.get(PREVIEW_HEADER);
  if (st && shown) {
    const p = await previewOf(actorId, shown === "1" ? null : shown); if (!p) { st.spaceChanged = "apercu"; return CHANGED(); }
    if (write && !opts.anyView) return NextResponse.json({ error: "Aperçu : passez sur votre compte pour modifier." }, { status: 409 });
    if (shown !== "1" && shown !== p.version) st.spaceChanged = `apercu:${p.version}`; // refait entre-temps : la page relit tout, sans mélanger les deux
    Object.assign(st, { actorId, spaceId: p.id, from: p.from, view: null });
    return { userId: p.id, email, actorId, couple: p.members, view: null, from: p.from, preview: { titles: p.titles } };
  }
  const space = await spaceOf(actorId, { write, expected: st?.req?.headers.get(SPACE_HEADER) ?? null });
  // Fusion ou séparation faite entre-temps par l'autre membre : la page est prévenue (en-tête x-space-changed, lib/api.ts) ;
  // une écriture partie d'une page qui montrait d'autres données est refusée.
  const now = space?.members ? space.id : null, before = st?.req?.headers.get(SPACE_HEADER) || null;
  if (st && now !== before) { st.spaceChanged = now ?? "-"; if (write && !opts.anyView) return CHANGED(); }
  if (!space) return { userId: actorId, email, actorId, couple: null, view: null, from: null };
  const wanted = st?.req?.headers.get(VIEW_HEADER) || null;
  const view = (wanted && space.members?.find((m) => m.id === wanted)) || null;
  if (view && write && !opts.anyView) return READ_ONLY(view.name);
  if (st && space.members) { st.actorId = actorId; st.spaceId = space.id; st.from = space.from; st.view = write ? null : view; }
  return { userId: space.id, email, actorId, couple: space.members, view, from: space.from };
}
