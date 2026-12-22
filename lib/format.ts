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
  // vrai signe moins (U+2212), comme dans formatPct
  return nf(`c${digits}${currency}`, { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(r).replace(/^-/, "−");
}

/** +1 234 € / −1 234 € (variation signée). */
export function formatEurSigned(v: number, digits = 0): string {
  const s = formatEur(Math.abs(v), digits);
  if (Math.abs(v) < 0.5 * 10 ** -digits) return s;
  return (v > 0 ? "+" : "−") + s;
}

/** 12,5 % ; signed → +12,5 % */
/** Pourcentage sans décimale inutile : 0 % (pas « 0,00 % »), 12,5 %. */
export function formatPctSmart(v: number, maxDigits = 1): string {
  const r = Math.round(v * 10 ** maxDigits) / 10 ** maxDigits;
  const s = nf(`ps${maxDigits}`, { minimumFractionDigits: 0, maximumFractionDigits: maxDigits }).format(Math.abs(r)) + " %";
  return (r < 0 ? "−" : "") + s;
}

/** Points de pourcentage : « −4,5 pt » */
export function formatPt(v: number, digits = 1, signed = true): string {
  const s = nf(`p${digits}`, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(v)) + " pt";
  if (Math.abs(v) < 0.5 * 10 ** -digits) return s;
  return (v < 0 ? "−" : signed ? "+" : "") + s;
}

export function formatPct(v: number, digits = 1, signed = false): string {
  const s = nf(`p${digits}`, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(v)) + " %";
  if (!signed) return (v < 0 ? "−" : "") + s;
  if (Math.abs(v) < 0.5 * 10 ** -digits) return s;
  return (v > 0 ? "+" : "−") + s;
}

/** Axes de graphiques uniquement : 36 000 → « 36 k€ ». */
export function axisEuro(v: number): string {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${nf("m", { maximumFractionDigits: 1 }).format(v / 1_000_000)}\u202fM€`;
  if (a >= 1_000) return `${nf("k", { maximumFractionDigits: 1 }).format(v / 1_000)}\u202fk€`;
  return `${Math.round(v)}\u202f€`;
}

/** 20/12/2026 */
export function formatDate(d: Date | string): string {
  const x = typeof d === "string" ? new Date(d) : d;
  return x.toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Nombre au format fr-BE (virgule décimale) : num(29.04, 1) → « 29,0 ». À utiliser à la place de toFixed dans les textes. */
export function num(v: number, digits = 0): string {
  return nf(`n${digits}`, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v).replace(/^-/, "−");
}

/** 1 234,5 (nombre sans unité) — maxDigits décimales au plus, minDigits au moins. */
export function formatNumber(v: number, maxDigits = 2, minDigits = 0): string {
  return nf(`n${minDigits}-${maxDigits}`, { minimumFractionDigits: minDigits, maximumFractionDigits: maxDigits }).format(v).replace(/^-/, "−");
}

/** « décembre 2026 » (long) ou « déc. 2026 » (short) */
export function formatMonthYear(d: Date | string, style: "long" | "short" = "long"): string {
  return (typeof d === "string" ? new Date(d) : d).toLocaleDateString(LOCALE, { month: style, year: "numeric" });
}

/** 20/12 */
export function formatDayMonth(d: Date | string): string {
  return (typeof d === "string" ? new Date(d) : d).toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit" });
}

/** 20/12 22:06 */
export function formatDateTime(d: Date | string): string {
  return (typeof d === "string" ? new Date(d) : d).toLocaleString(LOCALE, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** 22:06 */
export function formatTime(d: Date): string {
  return d.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
}

/** « 20 décembre 2026 » */
export function formatDateLong(d: Date | string): string {
  return (typeof d === "string" ? new Date(d) : d).toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric" });
}
