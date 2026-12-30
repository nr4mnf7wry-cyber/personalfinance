import { PrismaClient } from "@prisma/client";
import { viewContext } from "@/lib/couple/dataset";
import { hasView, viewResult } from "@/lib/couple/viewRows";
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
function viewOf(st: RequestState, base: Base) {
  const where = { userId: st.spaceId! };
  st.viewContext ??= Promise.all([base.category.findMany({ where, select: { group: true, name: true, ownerId: true } }), base.bankAccount.findMany({ where, select: { id: true, ownerId: true } }), base.goal.findMany({ where, select: { id: true, ownerId: true } })])
    .then(([categories, accounts, goals]) => viewContext(st.view!, { categories, accounts, goals }));
  return st.viewContext;
}
function extend(base: Base) {
  return base.$extends({ query: { $allModels: { async $allOperations({ model, operation, args, query }) {
    const run = () => withReadRetry(operation, () => query(args));
    const st = currentRequest();
    if (!st?.spaceId) return run(); // compte seul : rien ne change
    if (WRITES.has(operation) && model in TRACKED) return tracked(base, model, operation, args, run);
    if (st.view && READS.has(operation) && hasView(model)) return viewResult(model, await run(), await viewOf(st, base)) as any;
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
