// Formatage des nombres — un seul endroit, une seule locale (fr-BE).
// Tableaux et textes : montant complet. Notation compacte (12,3 k€) réservée aux axes de graphiques.
export const LOCALE = "fr-BE";

const cache = new Map<string, Intl.NumberFormat>();
const nf = (key: string, opts: Intl.NumberFormatOptions) => {
  let f = cache.get(key);
  if (!f) { f = new Intl.NumberFormat(LOCALE, opts); cache.set(key, f); }
  return f;
};

/** 12 345,67 € — évite « −0,00 € ». */
export function formatEur(v: number, digits = 2, currency = "EUR"): string {
  const r = Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v;
  return nf(`c${digits}${currency}`, { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(r);
}

/** +1 234 € / −1 234 € (variation signée). */
export function formatEurSigned(v: number, digits = 0): string {
  const s = formatEur(Math.abs(v), digits);
  if (Math.abs(v) < 0.5 * 10 ** -digits) return s;
  return (v > 0 ? "+" : "−") + s;
}

/** 12,5 % ; signed → +12,5 % */
export function formatPct(v: number, digits = 1, signed = false): string {
  const s = nf(`p${digits}`, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(v)) + " %";
  if (!signed) return (v < 0 ? "−" : "") + s;
  if (Math.abs(v) < 0.5 * 10 ** -digits) return s;
  return (v > 0 ? "+" : "−") + s;
}

/** Axes de graphiques uniquement : 36 000 → « 36 k€ ». */
export function axisEuro(v: number): string {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${nf("m", { maximumFractionDigits: 1 }).format(v / 1_000_000)} M€`;
  if (a >= 1_000) return `${nf("k", { maximumFractionDigits: 1 }).format(v / 1_000)} k€`;
  return `${Math.round(v)} €`;
}

/** 20/12/2026 */
export function formatDate(d: Date | string): string {
  const x = typeof d === "string" ? new Date(d) : d;
  return x.toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Nombre au format fr-BE (virgule décimale) : num(29.04, 1) → « 29,0 ». À utiliser à la place de toFixed dans les textes. */
export function num(v: number, digits = 0): string {
  return nf(`n${digits}`, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
}
