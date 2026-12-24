// Dates calendaires — SOURCE UNIQUE du « jour » (AAAA-MM-JJ) côté client et serveur.
// Les opérations sont des jours (stockées à midi local, ou à minuit UTC pour les jours internes) :
// « déjà acquis ? », « date future ? » se comparent par jour, jamais à l'heure près (Date.now()).
export const APP_TIME_ZONE = "Europe/Brussels";

// Jour calendaire AAAA-MM-JJ. Une date à minuit UTC pile est un « jour » interne ; toute autre
// date est lue dans le fuseau local (sinon minuit à Bruxelles deviendrait la veille en UTC).
export function dayKey(d: string | Date): string {
  if (typeof d === "string") return d.slice(0, 10);
  const utcMidnight = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  if (utcMidnight) return d.toISOString().slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

let fmt: Intl.DateTimeFormat | null = null;
/** Jour du calendrier à Bruxelles (AAAA-MM-JJ), quel que soit le fuseau de la machine (Vercel = UTC). */
export function localToday(now: Date = new Date()): string {
  fmt ??= new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
