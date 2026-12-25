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
