// Mois calendaires — helpers uniques (pur). Un mois est noté (année, mois 1–12) ; son index est y × 12 + m − 1.
/** Index continu d'un mois (année, mois 1–12) : permet de compter et comparer des mois sans cas « janvier ». */
export const monthIndex = (y: number, m: number) => y * 12 + (m - 1);
/** Inverse de monthIndex. */
export const fromIndex = (i: number) => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });
/** Clé « AAAA-MM ». */
export const monthKey = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
/** Nombre de mois calendaires de `from` à `to` (le jour est ignoré). */
export const monthsBetween = (from: Date, to: Date) => (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
/** 1er jour du mois situé `n` mois après celui de `d` (le jour de `d` est ignoré). */
export const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1);
