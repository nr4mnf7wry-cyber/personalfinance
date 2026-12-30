// Temporaire : une connexion à la fois sur l'adresse directe, 8 essais ; échec si l'une est refusée.
import { PrismaClient } from "@prisma/client";
const url = process.env.DATABASE_URL + (process.env.DATABASE_URL.includes("?") ? "&" : "?") + "connection_limit=1";
let ko = 0;
for (let i = 0; i < 8; i++) {
  const c = new PrismaClient({ datasources: { db: { url } } });
  try { await c.user.count(); } catch (e) { ko++; console.log(e.name, e.errorCode ?? e.code); }
  await c.$disconnect().catch(() => {}); await new Promise((r) => setTimeout(r, 1500));
}
process.exit(ko ? 1 : 0);
