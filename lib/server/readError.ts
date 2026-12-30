import { NextResponse } from "next/server";
import { currentRequest, runRequest } from "@/lib/server/context";
import { dbErrorCode } from "@/lib/server/dbError";
import { flushHistory } from "@/lib/server/history";

/**
 * Lecture impossible (base de données en panne, migration non appliquée…) : 500 { error }, jamais une liste vide.
 * Une liste vide passerait pour « aucune donnée » et fausserait les chiffres (patrimoine, fiscalité) sans avertissement.
 * Journal : la route et le code d'erreur seulement — jamais l'objet d'erreur brut, qui peut contenir des montants ou un e-mail.
 */
export function readFailed(route: string, err: unknown, error = "Lecture impossible. Réessayez dans un instant."): NextResponse {
  const code = dbErrorCode(err);
  console.error(`Erreur DB ${route} GET : ${code}`);
  // Le code technique (ex. P2024 = délai de connexion dépassé) part avec la réponse pour le diagnostic : jamais de donnée
  return NextResponse.json({ error, code }, { status: 500 });
}

/** Écriture impossible : 500 { error, code } (même journal que readFailed, sans donnée). */
export function writeFailed(route: string, err: unknown, error = "Enregistrement impossible. Réessayez dans un instant."): NextResponse {
  const code = dbErrorCode(err);
  console.error(`Erreur DB ${route} : ${code}`);
  return NextResponse.json({ error, code }, { status: 500 });
}

/** Le navigateur se trompe de compte (fusion ou séparation récente) : il relit alors sa situation. */
function stamp(r: Response): Response { const c = currentRequest()?.spaceChanged; if (c) r.headers.set("x-space-changed", c); return r; }

/** Enveloppe n'importe quel gestionnaire de route (POST, PUT…) : erreur imprévue → 500 { error, code }. */
export function safeRoute<A extends unknown[]>(route: string, handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    return runRequest(args[0], async () => {
      try {
        const r = await handler(...args);
        if (r.ok && currentRequest()?.log.length) await flushHistory((await import("@/lib/prisma")).prismaBase); // compte à deux : qui a changé quoi
        return stamp(r);
      } catch (err) { return writeFailed(route, err); }
    });
  };
}

/** Enveloppe un GET de route : toute erreur non prévue (base injoignable, pool saturé…) devient un 500 JSON
 *  { error, code } — jamais une page d'erreur brute « Erreur 500 » sans cause. */
export function safeGet<A extends unknown[]>(route: string, handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    return runRequest(args[0], async () => {
      try {
        const r = await handler(...args);
        if (r.ok && currentRequest()?.log.length) await flushHistory((await import("@/lib/prisma")).prismaBase); // ex. charges payées automatiquement
        return stamp(r);
      } catch (err) { return readFailed(route, err); }
    });
  };
}
