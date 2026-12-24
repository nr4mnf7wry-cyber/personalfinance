// État de lecture d'un document chiffré (profil fiscal, salaire mensuel) : décision pure, testée.
// Trois issues distinctes, jamais confondues : rien d'enregistré / lecture en échec / document illisible.
// Seuls « lu » et « absent » autorisent l'enregistrement automatique : on n'écrit jamais par-dessus
// un document que l'on n'a pas pu lire (sinon une seule frappe l'écraserait définitivement).
export type DocLoad<T> =
  | { status: "loading" }
  | { status: "absent" }                    // aucun document pour l'année : on peut partir d'un document vide
  | { status: "ok"; doc: T }
  | { status: "error"; message: string }    // lecture échouée (réseau, 500, déchiffrement)
  | { status: "invalid" };                  // document enregistré mais illisible (format non reconnu)

/** Réponse GET `{ <key>: document | null, invalid?: boolean }` → état de lecture. */
export function docLoadOf<T>(body: unknown, key: string): DocLoad<T> {
  if (!body || typeof body !== "object") return { status: "error", message: "Réponse illisible" };
  const b = body as Record<string, unknown>;
  if (b.invalid === true) return { status: "invalid" };
  if (b[key] == null) return { status: "absent" };
  return { status: "ok", doc: b[key] as T };
}

export function docLoadError<T>(e: unknown): DocLoad<T> {
  return { status: "error", message: e instanceof Error && e.message ? e.message : "Erreur inconnue" };
}

export const canAutosave = (l: DocLoad<unknown>) => l.status === "ok" || l.status === "absent";

/** Message à afficher (avec « Réessayer ») ; null si rien à signaler. `what` : « le profil fiscal », « le salaire mensuel »… */
export function docLoadMessage(l: DocLoad<unknown>, what: string): string | null {
  if (l.status === "error") return `Lecture impossible (${what}) : ${l.message}. Rien n'a été modifié ; réessayez.`;
  if (l.status === "invalid") return `Le document enregistré (${what}) n'a pas pu être lu (format non reconnu). Rien n'a été écrasé : aucune modification ne sera enregistrée tant qu'il n'est pas relu.`;
  return null;
}
