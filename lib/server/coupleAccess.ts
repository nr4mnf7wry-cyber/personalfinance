// Droit de fusionner : la proposition vient de l'autre membre, celui qui confirme voit alors les deux comptes.
import { NextResponse } from "next/server";
import type { Choices } from "@/lib/couple/dataset";
import { distinctNames, type Member } from "@/lib/couple/names";
import { localToday } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { mergeAccounts } from "@/lib/server/coupleStore";
import { logRouteError } from "@/lib/server/logError";
import { forgetSpace } from "@/lib/server/space";

/** Mois en cours à Bruxelles (AAAA-MM). */
export const currentYm = () => localToday().slice(0, 7);

export async function pendingMerge(userId: string): Promise<{ householdId: string; /** par ancienneté : même couleur partout */ people: Member[]; members: [Member, Member]; sources: [string, string]; from: string } | NextResponse> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { household: { select: { id: true, spaceUserId: true, mergeRequestedBy: true, mergeFrom: true, mergeConfirmedBy: true, members: { select: { id: true, name: true, email: true, spaceId: true }, orderBy: { createdAt: "asc" } } } } } });
  const h = u?.household; const no = (error: string, status = 409) => NextResponse.json({ error }, { status });
  if (!h) return no("Rejoignez d'abord votre partenaire avec son code");
  if (h.spaceUserId) return no("Le compte à deux existe déjà");
  if (h.members.length !== 2) return no("Votre partenaire doit d'abord vous rejoindre");
  if (!h.mergeRequestedBy) return no("Aucune fusion n'est proposée");
  if (h.mergeConfirmedBy) return no("La fusion est déjà prévue");
  if (h.mergeRequestedBy === userId) return no("Votre partenaire doit confirmer la fusion");
  const names = distinctNames(h.members); const asker = h.members.find((m) => m.id === h.mergeRequestedBy)!; const me = h.members.find((m) => m.id === userId)!;
  const of = (id: string) => names.find((n) => n.id === id)!;
  return { householdId: h.id, people: names, members: [of(asker.id), of(me.id)], sources: [asker.spaceId ?? asker.id, me.spaceId ?? me.id], from: h.mergeFrom ?? currentYm() };
}

/** Fusion programmée : faite à la première ouverture du site à partir du 1er du mois prévu. Un échec la laisse prévue (nouvel essai à l'ouverture suivante). */
export async function runDueMerge(userId: string): Promise<boolean> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { household: { select: { id: true, spaceUserId: true, mergeFrom: true, mergeConfirmedBy: true, mergeRequestedBy: true, mergeChoices: true, members: { select: { id: true, name: true, email: true }, orderBy: { createdAt: "asc" } } } } } });
  const h = u?.household; if (!h || h.spaceUserId || !h.mergeConfirmedBy || !h.mergeFrom || h.mergeFrom > currentYm() || h.members.length !== 2) return false;
  const names = distinctNames(h.members), asker = names.find((m) => m.id === h.mergeRequestedBy), other = names.find((m) => m.id !== h.mergeRequestedBy); if (!asker || !other) return false;
  const kept = h.mergeChoices as unknown as Choices & { seen: string[] };
  try { await mergeAccounts(h.id, [asker, other], { pairs: kept?.pairs ?? [], owners: kept?.owners ?? {} }, h.mergeFrom, kept?.seen ?? []); }
  catch (err) { logRouteError("fusion programmée", err); return false; }
  h.members.forEach((m) => forgetSpace(m.id));
  return true;
}
