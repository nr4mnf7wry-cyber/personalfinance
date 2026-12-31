// Fusion prévue plus tard : voir dès maintenant à quoi ressembleront les mois à deux. L'aperçu est une COPIE réunie des deux
// comptes (mêmes règles que la vraie fusion, lib/couple/dataset), jetable et en lecture seule : les comptes d'origine ne
// changent pas, la vraie fusion repart d'eux le jour venu.
//  • L'aperçu existant s'affiche tout de suite ; `ensurePreview` vérifie ensuite, en une requête, s'il est encore à jour.
//  • Rien n'attend rien : deux préparations en même temps écrivent chacune leur copie, la première finie est gardée.
//  • Les cours ne sont pas recopiés : lus dans les comptes d'origine (previewTitles).
import { randomUUID } from "node:crypto";
import { mergeDatasets, type Choices } from "@/lib/couple/dataset";
import { distinctNames, type Member } from "@/lib/couple/names";
import { prismaBase } from "@/lib/prisma";
import { currentYm } from "@/lib/server/coupleAccess";
import { newSpace, previewEmails, readDataset, shortLocks, stateOf, TX, writeDataset } from "@/lib/server/coupleStore";
import { logRouteError } from "@/lib/server/logError";
import { withReadRetry } from "@/lib/server/readRetry";

/** À augmenter quand les règles de fusion changent : les aperçus déjà prêts sont alors refaits. */
const RULES = 2;
/** Début de l'empreinte : dit au navigateur quel aperçu il montre. */
export const previewVersion = (hash: string) => hash.slice(0, 16);

type Shown = { id: string; members: Member[]; from: string; version: string; /** titre de l'aperçu → titres d'origine ; null : aperçu d'avant, qui a ses propres cours */ titles: Record<string, string[]> | null };
type Line = { spaceUserId: string | null; mergeFrom: string | null; ok: boolean; previewUserId: string | null; previewHash: string | null; previewTitles: Record<string, string[]> | null; members: { id: string; name: string | null; email: string }[] };
const TTL = 3_000; // une page fait une vingtaine de lectures d'un coup : la même réponse leur sert
const shared = globalThis as unknown as { __previews?: Map<string, { at: number; p: Promise<Shown | null> }> };
const cache = (shared.__previews ??= new Map());

/** Copie à lire pour cette personne ; null si aucune fusion n'est prévue ou si l'aperçu n'existe pas encore. `version` : celle que
 *  la page montre — différente de celle en mémoire, la base est relue. */
export async function previewOf(userId: string, version: string | null = null): Promise<Shown | null> {
  const c = cache.get(userId); if (c && Date.now() - c.at < TTL) { const known = await c.p.catch(() => null); if (known && (!version || known.version === version)) return known; }
  const p = readShown(userId); cache.set(userId, { at: Date.now(), p }); return p;
}
async function readShown(userId: string): Promise<Shown | null> {
  const [h] = await withReadRetry("findMany", () => prismaBase.$queryRaw<Line[]>`SELECT h."spaceUserId", h."mergeFrom", h."previewUserId", h."previewHash", h."previewTitles", (h."mergeConfirmedBy" IS NOT NULL AND h."mergeRequestedBy" IS NOT NULL) AS ok,
    (SELECT json_agg(json_build_object('id', m.id, 'name', m.name, 'email', m.email) ORDER BY m."createdAt") FROM "User" m WHERE m."householdId" = h.id) AS members FROM "User" u JOIN "Household" h ON h.id = u."householdId" WHERE u.id = ${userId}`);
  return h && h.ok && !h.spaceUserId && h.mergeFrom && h.previewUserId && h.members.length === 2 ? { id: h.previewUserId, members: distinctNames(h.members), from: h.mergeFrom, version: previewVersion(h.previewHash ?? ""), titles: h.previewTitles } : null;
}
export const forgetPreview = (ids: string[]) => ids.forEach((id) => cache.delete(id));

const select = { id: true, spaceUserId: true, mergeFrom: true, mergeConfirmedBy: true, mergeRequestedBy: true, mergeChoices: true, previewUserId: true, previewHash: true, members: { select: { id: true, name: true, email: true, spaceId: true }, orderBy: { createdAt: "asc" as const } } };
const household = async (userId: string) => (await withReadRetry("findUnique", () => prismaBase.user.findUnique({ where: { id: userId }, select: { household: { select } } })))?.household ?? null;
type Home = NonNullable<Awaited<ReturnType<typeof household>>>;
/** Confirmée par les deux, pas encore faite. */
const scheduled = (h: Home | null): h is Home & { mergeFrom: string } => !!h && !h.spaceUserId && !!h.mergeConfirmedBy && !!h.mergeRequestedBy && !!h.mergeFrom && h.members.length === 2;

/** L'autre personne a fini la même préparation avant : cette copie est annulée, la sienne est gardée. */
class Taken extends Error {}
const building = new Map<string, Promise<{ version: string } | null>>();
/** Prépare l'aperçu, ou le garde s'il est à jour. null = plus de fusion prévue. */
export function ensurePreview(userId: string): Promise<{ version: string } | null> {
  const p = building.get(userId) ?? ensure(userId).finally(() => building.delete(userId)); building.set(userId, p); return p;
}
async function ensure(userId: string): Promise<{ version: string } | null> {
  const h = await household(userId); if (!scheduled(h)) return null;
  const names = distinctNames(h.members), source = (id: string) => h.members.find((m) => m.id === id)?.spaceId ?? id;
  const asker = names.find((m) => m.id === h.mergeRequestedBy), other = names.find((m) => m.id !== h.mergeRequestedBy); if (!asker || !other) return null;
  const kept = h.mergeChoices as unknown as Choices | null; const ids = [source(asker.id), source(other.id)];
  const hash = await stateOf(prismaBase, ids, [RULES, h.mergeFrom, currentYm(), kept, names]);
  if (h.previewUserId && h.previewHash === hash) return { version: previewVersion(hash) };
  const [A, B] = await Promise.all(ids.map(readDataset)); // modifié pendant la lecture : l'empreinte ne correspond plus, l'aperçu sera refait
  const D = mergeDatasets(A, B, { pairs: kept?.pairs ?? [], owners: kept?.owners ?? {} }, [asker, other], randomUUID, h.mergeFrom);
  const mine = previewEmails(h.id);
  try {
    await prismaBase.$transaction(async (tx) => {
      await shortLocks(tx); const space = await newSpace(tx, names.map((m) => m.name).join(" et "), `${mine}${randomUUID()}@compte.invalid`);
      await writeDataset(tx, space.id, D, false);
      // Rendue visible seulement si rien n'a changé depuis : ni fusion faite ou annulée, ni autre aperçu prêt
      const { count } = await tx.household.updateMany({ where: { id: h.id, spaceUserId: null, mergeConfirmedBy: h.mergeConfirmedBy, mergeFrom: h.mergeFrom, previewUserId: h.previewUserId }, data: { previewUserId: space.id, previewHash: hash, previewTitles: D.titles ?? {} } });
      if (!count) throw new Taken();
      // L'aperçu remplacé reste lisible par une page déjà ouverte ; le suivant l'effacera
      if (h.previewUserId) await tx.user.updateMany({ where: { id: h.previewUserId, isSpace: true, NOT: { email: { startsWith: mine } } }, data: { email: `${mine}${randomUUID()}@compte.invalid` } });
    }, TX);
  } catch (err) {
    if (!(err instanceof Taken)) throw err;
    forgetPreview(h.members.map((m) => m.id)); const now = await previewOf(userId); return now && { version: now.version };
  }
  forgetPreview(h.members.map((m) => m.id));
  const now = await previewOf(userId); const keep = [now?.id, h.previewUserId].filter((x): x is string => !!x);
  await prismaBase.user.deleteMany({ where: { isSpace: true, email: { startsWith: mine }, id: { notIn: keep } } }).catch((err) => logRouteError("aperçus à effacer", err));
  return { version: previewVersion(hash) };
}
