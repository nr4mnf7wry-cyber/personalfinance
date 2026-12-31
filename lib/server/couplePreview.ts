// Fusion prévue plus tard : voir dès maintenant à quoi ressembleront les mois à deux. L'aperçu est une COPIE réunie des deux
// comptes (mêmes règles que la vraie fusion, lib/couple/dataset), jetable et en lecture seule : les comptes d'origine ne
// changent pas, la vraie fusion repart d'eux le jour venu. Refaite quand l'un des deux comptes a changé.
import { createHash, randomUUID } from "node:crypto";
import { mergeDatasets, type Choices, type Dataset } from "@/lib/couple/dataset";
import { distinctNames, type Member } from "@/lib/couple/names";
import { prismaBase } from "@/lib/prisma";
import { currentYm } from "@/lib/server/coupleAccess";
import { newSpace, readDataset, TX, writeDataset } from "@/lib/server/coupleStore";

const select = { id: true, spaceUserId: true, mergeFrom: true, mergeConfirmedBy: true, mergeRequestedBy: true, mergeChoices: true, previewUserId: true, previewHash: true, members: { select: { id: true, name: true, email: true, spaceId: true }, orderBy: { createdAt: "asc" as const } } };
const household = async (userId: string) => (await prismaBase.user.findUnique({ where: { id: userId }, select: { household: { select } } }))?.household ?? null;
type Home = NonNullable<Awaited<ReturnType<typeof household>>>;
/** Confirmée par les deux, pas encore faite. */
const scheduled = (h: Home | null): h is Home & { mergeFrom: string } => !!h && !h.spaceUserId && !!h.mergeConfirmedBy && !!h.mergeRequestedBy && !!h.mergeFrom && h.mergeFrom > currentYm() && h.members.length === 2;

/** Copie à lire pour cette personne ; null si aucune fusion n'est prévue ou si l'aperçu n'existe pas encore. */
export async function previewOf(userId: string): Promise<{ id: string; members: Member[]; from: string } | null> {
  const h = await household(userId); return scheduled(h) && h.previewUserId ? { id: h.previewUserId, members: distinctNames(h.members), from: h.mergeFrom } : null;
}

/** Même contenu = même empreinte, quel que soit l'ordre des lignes lues. */
export function fingerprint(sets: Dataset[], extra: unknown): string {
  const h = createHash("sha256"); h.update(JSON.stringify(extra));
  for (const d of sets) for (const [k, v] of Object.entries(d)) h.update(`${k}:${Array.isArray(v) ? v.map((r) => JSON.stringify(r)).sort().join("|") : JSON.stringify(v)}`);
  return h.digest("hex");
}

/** Prépare l'aperçu, ou le garde s'il est à jour. null = plus de fusion prévue. */
export async function ensurePreview(userId: string): Promise<{ version: string } | null> {
  const h = await household(userId); if (!scheduled(h)) return null;
  const names = distinctNames(h.members), source = (id: string) => h.members.find((m) => m.id === id)?.spaceId ?? id;
  const asker = names.find((m) => m.id === h.mergeRequestedBy), other = names.find((m) => m.id !== h.mergeRequestedBy); if (!asker || !other) return null;
  const [A, B] = await Promise.all([readDataset(prismaBase, source(asker.id)), readDataset(prismaBase, source(other.id))]);
  const kept = h.mergeChoices as unknown as Choices | null; const hash = fingerprint([A, B], [h.mergeFrom, currentYm(), kept, names]);
  if (h.previewUserId && h.previewHash === hash) return { version: hash };
  return prismaBase.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Household" WHERE id = ${h.id} FOR UPDATE`; // les deux ouvrent l'aperçu en même temps ; ou annulé entre-temps
    const now = await tx.household.findUnique({ where: { id: h.id }, select: { spaceUserId: true, mergeConfirmedBy: true, mergeFrom: true, previewUserId: true, previewHash: true } });
    if (!now || now.spaceUserId || !now.mergeConfirmedBy || now.mergeFrom !== h.mergeFrom) return null;
    if (now.previewUserId && now.previewHash === hash) return { version: hash };
    const space = await newSpace(tx, names.map((m) => m.name).join(" et "));
    await writeDataset(tx, space.id, mergeDatasets(A, B, { pairs: kept?.pairs ?? [], owners: kept?.owners ?? {} }, [asker, other], randomUUID, h.mergeFrom));
    await tx.household.update({ where: { id: h.id }, data: { previewUserId: space.id, previewHash: hash } });
    if (now.previewUserId) await tx.user.deleteMany({ where: { id: now.previewUserId, isSpace: true } });
    return { version: hash };
  }, TX);
}
