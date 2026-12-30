import { PrismaClient } from "@prisma/client";
import { viewContext } from "@/lib/couple/dataset";
import { datedBefore, hasView, viewResult } from "@/lib/couple/viewRows";
import { currentRequest, type RequestState } from "@/lib/server/context";
import { serverlessUrl } from "@/lib/server/dbUrl";
import { TRACKED, tracked, WRITES } from "@/lib/server/history";
import { withReadRetry } from "@/lib/server/readRetry";

const READS = new Set(["findMany", "findFirst", "findUnique", "findFirstOrThrow", "findUniqueOrThrow"]);

function createBase() {
  const url = serverlessUrl(process.env.DATABASE_URL, !!process.env.VERCEL, process.env.DATABASE_URL_POOLED);
  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"], ...(url ? { datasources: { db: { url } } } : {}),
    // Transactions : attendre une connexion libre jusqu'à 10 s (2 s par défaut → « Unable to start a transaction in the
    // given time » dès que le pool de l'instance est occupé) et 15 s pour s'exécuter (5 s par défaut).
    transactionOptions: { maxWait: 10_000, timeout: 15_000 },
  });
}
type Base = ReturnType<typeof createBase>;

/** Propriétaires des revenus, comptes et objectifs : lus une fois par requête, seulement pour une vue séparée. */
function viewOf(st: RequestState, base: Base, model: string) {
  const where = { userId: st.spaceId! };
  st.viewContext ??= Promise.all([base.category.findMany({ where, select: { group: true, name: true, ownerId: true } }), base.bankAccount.findMany({ where, select: { id: true, ownerId: true, pastOwnerId: true } }), base.goal.findMany({ where, select: { id: true, ownerId: true } })])
    .then(([categories, accounts, goals]) => ({ ...viewContext(st.view!, { categories, accounts, goals }, st.from), withCommon: true }));
  // Total d'un mois d'avant la mise en commun : la part de chacun dépend de ses lignes datées
  if (model === "MonthEntry" && st.from) {
    const [y, m] = st.from.split("-").map(Number);
    st.viewDated ??= Promise.all([st.viewContext, base.dayEntry.findMany({ where: { ...where, group: { not: "revenus" }, OR: [{ year: { lt: y } }, { year: y, month: { lt: m } }] }, select: { year: true, month: true, group: true, category: true, subCategory: true, amount: true, pastOwnerId: true } })])
      .then(([c, days]) => { c.dated = datedBefore(days, c.owner, st.from); });
    return st.viewDated.then(() => st.viewContext!);
  }
  return st.viewContext;
}
// Nouvelle ligne : à qui elle compte si son mois est d'avant la mise en commun (la personne qui la saisit)
const PAST: Record<string, string> = { DayEntry: "pastOwnerId", PlannedItem: "pastOwnerId", MonthEntry: "pastShare" };
function withPast(model: string, operation: string, args: any, actorId: string) {
  const field = PAST[model]; if (!field) return args;
  const add = (d: any) => (d.group === "revenus" || d[field] !== undefined ? d : { ...d, [field]: field === "pastShare" ? { [actorId]: 1 } : actorId });
  if (operation === "create") return { ...args, data: add(args.data) };
  if (operation.startsWith("createMany")) return { ...args, data: Array.isArray(args.data) ? args.data.map(add) : add(args.data) };
  return operation === "upsert" ? { ...args, create: add(args.create) } : args;
}
function extend(base: Base) {
  return base.$extends({ query: { $allModels: { async $allOperations({ model, operation, args: given, query }) {
    const st = currentRequest(); const args = st?.spaceId && st.actorId ? withPast(model, operation, given, st.actorId) : given;
    const run = () => withReadRetry(operation, () => query(args));
    if (!st?.spaceId) return run(); // compte seul : rien ne change
    if (WRITES.has(operation) && model in TRACKED) return tracked(base, model, operation, args, run);
    if (st.view && READS.has(operation) && hasView(model)) return viewResult(model, await run(), await viewOf(st, base, model)) as any;
    return run();
  } } } });
}

const globalForPrisma = global as unknown as { prismaBase?: Base; prisma?: ReturnType<typeof extend> };
// Un seul client par instance (aussi en production : une fonction réutilisée garde son pool au lieu d'en ouvrir un autre)
/** Client sans vue ni historique : lib/server (fusion, historique) seulement. */
export const prismaBase = globalForPrisma.prismaBase ?? createBase();
globalForPrisma.prismaBase = prismaBase;
export const prisma = globalForPrisma.prisma ?? extend(prismaBase);
globalForPrisma.prisma = prisma;
