// Helpers numériques uniques (pur).
/** Arrondi au centime : Math.round(x × 100) / 100. */
export const r2 = (x: number) => Math.round(x * 100) / 100;
/** Somme d'une liste de nombres (0 si vide). */
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
