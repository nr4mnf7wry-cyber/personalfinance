import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { distinctNames } from "@/lib/couple/names";
import { isYm, ymLabel } from "@/lib/couple/period";
import { prisma, prismaBase } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { currentYm, runDueMerge } from "@/lib/server/coupleAccess";
import { previewVersion } from "@/lib/server/couplePreview";
import { completeCharges, dropPreview } from "@/lib/server/coupleStore";
import { newInviteCode } from "@/lib/server/invite";
import { logRouteError } from "@/lib/server/logError";
import { safeGet, safeRoute } from "@/lib/server/readError";
import { forgetSpace } from "@/lib/server/space";
import { viewOf } from "@/lib/server/taxSharing";

export const maxDuration = 60; // fusion programmée faite à l'ouverture

const load = (id: string) => prisma.user.findUnique({ where: { id }, select: { id: true, name: true, email: true, spaceId: true,
  household: { select: { id: true, spaceUserId: true, mergedAt: true, mergeRequestedBy: true, mergeFrom: true, mergeConfirmedBy: true, mergeToCheck: true, chargesAt: true, taxSharing: true, previewUserId: true, previewHash: true, members: { select: { id: true, name: true, email: true, spaceId: true }, orderBy: { createdAt: "asc" } } } } } });

// GET /api/couple → compte à deux (membres, espace) ou proposition en attente
async function getHandler() {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  await runDueMerge(auth.userId);
  const u = await load(auth.userId); const h = u?.household ?? null;
  const people = distinctNames(h?.members ?? (u ? [u] : []));
  const merged = !!h?.spaceUserId && u?.spaceId === h.spaceUserId;
  if (merged && !h!.chargesAt && h!.mergeFrom) await completeCharges({ id: h!.id, spaceUserId: h!.spaceUserId!, from: h!.mergeFrom }, people, auth.userId).catch((err) => logRouteError("charges à deux", err));
  return NextResponse.json({ me: auth.userId, name: people.find((p) => p.id === auth.userId)?.name ?? "Moi", members: merged ? people : null, spaceId: u?.spaceId ?? null, since: merged ? h!.mergedAt : null,
    from: merged ? h!.mergeFrom : null, toCheck: merged ? h!.mergeToCheck : null, tax: merged ? viewOf(h!.taxSharing, people) : null,
    household: h ? { people, requestedBy: merged ? null : h.mergeRequestedBy, from: merged ? null : h.mergeFrom, confirmed: !merged && !!h.mergeConfirmedBy, preview: !merged && h.previewUserId && h.previewHash ? previewVersion(h.previewHash) : null,
      /** date passée, fusion pas encore faite : en cours ailleurs, ou à réessayer */ due: !merged && !!h.mergeConfirmedBy && !!h.mergeFrom && h.mergeFrom <= currentYm() } : null });
}

// POST { action } : « start » propose la fusion à partir d'un mois (crée le foyer et un code si vous êtes seul) ; « cancel » la
// retire, même confirmée tant qu'elle n'a pas eu lieu ; « date » change le premier mois commun ; « checked » : doublons vérifiés
async function postHandler(req: Request) {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  const p = z.object({ action: z.enum(["start", "cancel", "date", "checked"]), from: z.string().refine(isYm).optional() }).safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Demande invalide" }, { status: 400 });
  const u = await load(auth.userId); if (!u) return NextResponse.json({ error: "Compte introuvable" }, { status: 404 });
  if (p.data.action === "date" || p.data.action === "checked") {
    const h = u.household; if (!h?.spaceUserId || u.spaceId !== h.spaceUserId) return NextResponse.json({ error: "Vous n'avez pas de compte à deux" }, { status: 409 });
    if (p.data.action === "checked") { await prisma.household.update({ where: { id: h.id }, data: { mergeToCheck: Prisma.DbNull } }); return NextResponse.json({ ok: true }); }
    const from = p.data.from; if (!from || from > currentYm()) return NextResponse.json({ error: "Choisissez un mois passé ou le mois en cours" }, { status: 400 });
    if (from !== h.mergeFrom) {
      await prisma.household.update({ where: { id: h.id }, data: { mergeFrom: from } });
      await prismaBase.changeLog.create({ data: { userId: h.spaceUserId, actorId: u.id, model: "Household", action: "update", label: "Compte à deux", changes: [{ f: "À partir de", from: h.mergeFrom ? ymLabel(h.mergeFrom) : null, to: ymLabel(from), t: "text" }] } });
      h.members.forEach((m) => forgetSpace(m.id));
    }
    return NextResponse.json({ ok: true });
  }
  if (u.household?.spaceUserId) return NextResponse.json({ error: "Vous avez déjà un compte à deux" }, { status: 409 });
  if (p.data.action === "cancel") {
    if (u.household) await prisma.household.update({ where: { id: u.household.id }, data: { mergeRequestedBy: null, mergeRequestedAt: null, mergeFrom: null, mergeConfirmedBy: null, mergeChoices: Prisma.DbNull } });
    if (u.household) await dropPreview(prismaBase, u.household.id);
    return NextResponse.json({ ok: true });
  }
  if ((u.household?.members.length ?? 0) > 2) return NextResponse.json({ error: "Un compte à deux réunit deux personnes : votre foyer en compte davantage" }, { status: 409 });
  if (u.household?.mergeConfirmedBy) return NextResponse.json({ error: "La fusion est déjà prévue" }, { status: 409 });
  const asked = { mergeRequestedBy: u.id, mergeRequestedAt: new Date(), mergeFrom: p.data.from ?? currentYm() };
  let householdId = u.household?.id ?? null;
  if (householdId) await prisma.household.update({ where: { id: householdId }, data: asked });
  else { householdId = (await prisma.household.create({ data: asked })).id; await prisma.user.update({ where: { id: u.id }, data: { householdId } }); }
  // Seul dans le foyer : un code à donner à l'autre personne (48 h, usage unique)
  const code = (u.household?.members.length ?? 1) < 2 ? (await prisma.householdInvite.create({ data: { householdId, code: newInviteCode(), createdByUserId: u.id } })).code : null;
  return NextResponse.json({ ok: true, code });
}
export const GET = safeGet("/api/couple", getHandler);
export const POST = safeRoute("/api/couple POST", postHandler);
