import { PrismaClient } from "@prisma/client";
import { withReadRetry } from "@/lib/server/readRetry";

function create() {
  return new PrismaClient({ log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"] })
    .$extends({ query: { $allModels: { $allOperations({ operation, args, query }) { return withReadRetry(operation, () => query(args)); } } } });
}

const globalForPrisma = global as unknown as { prisma?: ReturnType<typeof create> };
// Un seul client par instance (aussi en production : une fonction réutilisée garde son pool au lieu d'en ouvrir un autre)
export const prisma = globalForPrisma.prisma ?? create();
globalForPrisma.prisma = prisma;
