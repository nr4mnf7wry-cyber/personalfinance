// Contrôle temporaire : l'adresse mutualisée répond-elle dans ce projet ? (aucune donnée affichée)
import { PrismaClient } from "@prisma/client";
const base = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL || "";
const url0 = base.replace("@db.prisma.io", "@pooled.db.prisma.io");
if (!url0.includes("@pooled.db.prisma.io")) { console.log("autre hébergeur"); process.exit(1); }
const url = url0 + (url0.includes("?") ? "&" : "?") + "pgbouncer=true&connection_limit=5&pool_timeout=20";
const clients = Array.from({ length: 6 }, () => new PrismaClient({ datasources: { db: { url } } }));
try {
  for (let k = 0; k < 3; k++) await Promise.all(clients.flatMap((c) => [c.user.count(), c.user.count(), c.user.count()]));
  await clients[0].$transaction(async (tx) => { await tx.user.count(); await tx.user.count(); });
  console.log("ok"); process.exit(0);
} catch (e) { console.log(e.name, e.errorCode ?? e.code); process.exit(1); }
