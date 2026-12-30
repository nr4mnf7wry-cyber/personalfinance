import { PrismaClient } from "@prisma/client";
import { serverlessUrl } from "@/lib/server/dbUrl";
import { withReadRetry } from "@/lib/server/readRetry";

function create() {
  const url = serverlessUrl(process.env.DATABASE_URL, !!process.env.VERCEL, process.env.DATABASE_URL_POOLED);
  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"], ...(url ? { datasources: { db: { url } } } : {}),
    // Transactions : attendre une connexion libre jusqu'à 10 s (2 s par défaut → « Unable to start a transaction in the
    // given time » dès que le pool de l'instance est occupé) et 15 s pour s'exécuter (5 s par défaut).
    transactionOptions: { maxWait: 10_000, timeout: 15_000 },
  })
    .$extends({ query: { $allModels: { $allOperations({ operation, args, query }) { return withReadRetry(operation, () => query(args)); } } } });
}

const globalForPrisma = global as unknown as { prisma?: ReturnType<typeof create> };
// Un seul client par instance (aussi en production : une fonction réutilisée garde son pool au lieu d'en ouvrir un autre)
export const prisma = globalForPrisma.prisma ?? create();
globalForPrisma.prisma = prisma;
