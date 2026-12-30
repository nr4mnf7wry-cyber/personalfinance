// Droit de fusionner : la proposition vient de l'autre membre, celui qui confirme voit alors les deux comptes.
import { NextResponse } from "next/server";
import { distinctNames, type Member } from "@/lib/couple/names";
import { prisma } from "@/lib/prisma";

export async function pendingMerge(userId: string): Promise<{ householdId: string; /** par ancienneté : même couleur partout */ people: Member[]; members: [Member, Member]; sources: [string, string] } | NextResponse> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { household: { select: { id: true, spaceUserId: true, mergeRequestedBy: true, members: { select: { id: true, name: true, email: true, spaceId: true }, orderBy: { createdAt: "asc" } } } } } });
  const h = u?.household; const no = (error: string, status = 409) => NextResponse.json({ error }, { status });
  if (!h) return no("Rejoignez d'abord votre partenaire avec son code");
  if (h.spaceUserId) return no("Le compte à deux existe déjà");
  if (h.members.length !== 2) return no("Votre partenaire doit d'abord vous rejoindre");
  if (!h.mergeRequestedBy) return no("Aucune fusion n'est proposée");
  if (h.mergeRequestedBy === userId) return no("Votre partenaire doit confirmer la fusion");
  const names = distinctNames(h.members); const asker = h.members.find((m) => m.id === h.mergeRequestedBy)!; const me = h.members.find((m) => m.id === userId)!;
  const of = (id: string) => names.find((n) => n.id === id)!;
  return { householdId: h.id, people: names, members: [of(asker.id), of(me.id)], sources: [asker.spaceId ?? asker.id, me.spaceId ?? me.id] };
}
