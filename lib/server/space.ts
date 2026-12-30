// Où se trouvent les données d'une personne : dans son compte, ou dans l'espace commun d'un compte à deux.
import { distinctNames, type Member } from "@/lib/couple/names";
import { prisma } from "@/lib/prisma";

export type Space = { id: string; members: Member[] };
const TTL = 20_000;
type Entry = { at: number; space: Space | { id: string; members: null } | null };
const shared = globalThis as unknown as { __spaces?: Map<string, Entry> }; // commun à toutes les routes du serveur
const cache = (shared.__spaces ??= new Map<string, Entry>());
export const forgetSpace = (userId: string) => cache.delete(userId);

/**
 * null = données personnelles. `expected` : espace que le navigateur croit être le bon ; différent de la valeur en
 * mémoire → relu (l'autre membre vient de fusionner ou de séparer). Une écriture relit toujours.
 */
export async function spaceOf(userId: string, opts: { write: boolean; expected: string | null }): Promise<{ id: string; members: Member[] | null } | null> {
  const c = cache.get(userId);
  if (c && !opts.write && Date.now() - c.at < TTL && (opts.expected == null || opts.expected === (c.space?.id ?? "-"))) return c.space;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { spaceId: true, household: { select: { spaceUserId: true, members: { select: { id: true, name: true, email: true, spaceId: true }, orderBy: { createdAt: "asc" } } } } } });
  const id = u?.spaceId ?? null;
  // Espace commun : celui du foyer, partagé par ses deux membres. Sinon (après une séparation) : espace personnel.
  const couple = id && u?.household?.spaceUserId === id ? u.household.members.filter((m) => m.spaceId === id) : null;
  const space = id ? { id, members: couple && couple.length === 2 ? distinctNames(couple) : null } : null;
  cache.set(userId, { at: Date.now(), space });
  return space;
}
