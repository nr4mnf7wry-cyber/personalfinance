// Recherche locale tolérante : accents, majuscules et fautes de frappe (1 erreur par mot de 4 lettres ou plus,
// 2 à partir de 8). Aucun service externe : l'index est construit et interrogé dans le navigateur.
export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9€%]+/g, " ").trim();

/** Distance d'édition bornée (arrêt dès que `max` est dépassé). */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** Score d'un mot cherché dans un texte normalisé (0 = absent). */
function wordScore(w: string, hay: string, words: string[]): number {
  if (hay.includes(w)) return words.some((x) => x.startsWith(w)) ? 3 : 2;
  if (w.length < 4) return 0;
  const max = w.length >= 8 ? 2 : 1;
  return words.some((x) => within(w, x.slice(0, w.length + max), max) || within(w, x, max)) ? 1 : 0;
}

export type Indexed<T> = { item: T; title: string; text: string; words: string[]; boost: number };
/** Le premier champ est le titre (correspondances favorisées), les suivants : mots-clés, synonymes, détails. */
export const indexOf = <T,>(item: T, fields: (string | undefined | null)[], boost = 0): Indexed<T> => {
  const text = norm(fields.filter(Boolean).join(" "));
  return { item, title: norm(fields[0] ?? ""), text, words: text.split(" "), boost };
};

/** Résultats triés : tous les mots doivent correspondre ; le titre exact et le début de mot priment. */
export function search<T>(index: Indexed<T>[], query: string, limit = 40): T[] {
  const qs = norm(query).split(" ").filter(Boolean);
  if (!qs.length) return [];
  const scored: { s: number; i: Indexed<T> }[] = [];
  for (const i of index) {
    let s = 0;
    for (const w of qs) { const ws = wordScore(w, i.text, i.words); if (!ws) { s = 0; break; } s += ws + (i.title.includes(w) ? 2 : 0); }
    if (s) scored.push({ s: s + i.boost, i });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.i.item);
}
