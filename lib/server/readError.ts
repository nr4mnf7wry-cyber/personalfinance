import { NextResponse } from "next/server";

/**
 * Lecture impossible (base de données en panne, migration non appliquée…) : 500 { error }, jamais une liste vide.
 * Une liste vide passerait pour « aucune donnée » et fausserait les chiffres (patrimoine, fiscalité) sans avertissement.
 * Journal : la route et le code d'erreur seulement — jamais l'objet d'erreur brut, qui peut contenir des montants ou un e-mail.
 */
export function readFailed(route: string, err: unknown, error = "Lecture impossible. Réessayez dans un instant."): NextResponse {
  const e = err as { code?: unknown; name?: unknown } | null;
  const code = typeof e?.code === "string" ? e.code : typeof e?.name === "string" ? e.name : "inconnue";
  console.error(`Erreur DB ${route} GET : ${code}`);
  // Le code technique (ex. P2024 = délai de connexion dépassé) part avec la réponse pour le diagnostic : jamais de donnée
  return NextResponse.json({ error, code }, { status: 500 });
}

/** Écriture impossible : 500 { error, code } (même journal que readFailed, sans donnée). */
export function writeFailed(route: string, err: unknown, error = "Enregistrement impossible. Réessayez dans un instant."): NextResponse {
  const e = err as { code?: unknown; name?: unknown } | null;
  const code = typeof e?.code === "string" ? e.code : typeof e?.name === "string" ? e.name : "inconnue";
  console.error(`Erreur DB ${route} : ${code}`);
  return NextResponse.json({ error, code }, { status: 500 });
}

/** Enveloppe n'importe quel gestionnaire de route (POST, PUT…) : erreur imprévue → 500 { error, code }. */
export function safeRoute<A extends unknown[]>(route: string, handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try { return await handler(...args); }
    catch (err) { return writeFailed(route, err); }
  };
}

/** Enveloppe un GET de route : toute erreur non prévue (base injoignable, pool saturé…) devient un 500 JSON
 *  { error, code } — jamais une page d'erreur brute « Erreur 500 » sans cause. */
export function safeGet<A extends unknown[]>(route: string, handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try { return await handler(...args); }
    catch (err) { return readFailed(route, err); }
  };
}
