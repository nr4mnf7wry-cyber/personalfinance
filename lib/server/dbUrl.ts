/**
 * Adresse de la base utilisée par l'application (pas par les migrations, qui gardent DATABASE_URL).
 * Prisma Postgres a deux adresses : directe (db.prisma.io, 45 connexions au plus sur l'offre gratuite, gardées ouvertes
 * par chaque instance Vercel même endormie) et mutualisée (pooled.db.prisma.io, 500 connexions, PgBouncer). L'intégration
 * Vercel met la directe dans DATABASE_URL : quelques instances suffisaient à la saturer, et chaque nouvelle requête échouait
 * avec PrismaClientInitializationError. Sur Vercel, l'application passe donc toujours par l'adresse mutualisée.
 * Source : https://www.prisma.io/docs/postgres/database/connection-pooling (consulté le 30/12/2026).
 */
const DIRECT = "db.prisma.io", POOLED = "pooled.db.prisma.io";

const hostOf = (url: string) => url.match(/^postgres(?:ql)?:\/\/(?:[^@/]*@)?([^:/?]+)/i)?.[1]?.toLowerCase() ?? null;
const has = (url: string, param: string) => new RegExp(`[?&]${param}=`).test(url);
const add = (url: string, param: string, value: string) => (has(url, param) ? url : `${url}${url.includes("?") ? "&" : "?"}${param}=${value}`);

/** Un réglage déjà présent dans l'adresse est respecté ; hors serverless, l'adresse est rendue telle quelle. */
export function serverlessUrl(url: string | undefined, serverless: boolean, pooledUrl?: string): string | undefined {
  if (!serverless) return url;
  let u = pooledUrl || url;
  if (!u) return u;
  if (hostOf(u) === DIRECT) u = u.replace(`@${DIRECT}`, `@${POOLED}`);
  // PgBouncer en mode transaction : Prisma 5 ne doit pas y réutiliser ses requêtes préparées (pgbouncer=true)
  const pooled = hostOf(u) === POOLED;
  if (pooled) u = add(u, "pgbouncer", "true");
  return add(add(u, "connection_limit", pooled ? "5" : "3"), "pool_timeout", "20");
}
