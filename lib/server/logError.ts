import { dbErrorCode } from "@/lib/server/dbError";
// Journal d'erreur sans donnée personnelle : la route, le nom et le code de l'erreur, et la
// première ligne du message (jamais l'objet brut : une PrismaClientValidationError recopie
// les arguments de la requête — montants, noms, e-mail — dans les lignes suivantes).
export function errorSummary(err: unknown): { name: string; code?: string; message?: string } {
  if (!(err instanceof Error)) return { name: typeof err };
  const found = dbErrorCode(err);
  const code = found === err.name ? undefined : found;
  const message = err.message.split("\n")[0].slice(0, 160);
  return { name: err.name, ...(code ? { code } : {}), message };
}

export function logRouteError(route: string, err: unknown) {
  const s = errorSummary(err);
  console.error(`Erreur ${route} : ${s.name}${s.code ? ` ${s.code}` : ""}${s.message ? ` — ${s.message}` : ""}`);
}
