/**
 * Fonctions serverless (Vercel) : chaque instance ouvre son propre pool. Une page lance une dizaine de lectures en
 * parallèle → une dizaine d'instances → par défaut 5 connexions chacune, assez pour saturer une base gratuite
 * (« too many connections » : lectures en erreur, connexion refusée). Recommandation Prisma pour le serverless :
 * une connexion par instance, attente du pool un peu plus longue. Un réglage déjà présent dans l'URL est respecté.
 */
export function serverlessUrl(url: string | undefined, serverless: boolean): string | undefined {
  if (!url || !serverless || /[?&]connection_limit=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}connection_limit=1${/[?&]pool_timeout=/.test(url) ? "" : "&pool_timeout=20"}`;
}
