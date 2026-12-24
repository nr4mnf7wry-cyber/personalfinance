// Performance des investissements — méthodes documentées et testées.
//  • XIRR (rendement pondéré par les capitaux) : rendement de l'investisseur, tient compte
//    du moment des versements et retraits.
//  • TWR (rendement pondéré par le temps) : rendement des placements eux-mêmes, neutre vis-à-vis
//    des flux. Calcul exact : valorisation juste avant chaque flux, sous-périodes chaînées.
export type Flow = { date: string; amount: number }; // point de vue investisseur : versement < 0, retrait/valeur finale > 0

const YEAR_MS = 365 * 86_400_000;

function npv(rate: number, flows: Flow[], t0: number) {
  return flows.reduce((s, f) => s + f.amount / Math.pow(1 + rate, (Date.parse(f.date) - t0) / YEAR_MS), 0);
}

/** XIRR annualisé, ou null si non défini (pas de flux de signes opposés, pas de convergence). */
export function xirr(flows: Flow[]): number | null {
  const fs = flows.filter((f) => Math.abs(f.amount) > 1e-9).sort((a, b) => a.date.localeCompare(b.date));
  if (fs.length < 2 || !fs.some((f) => f.amount < 0) || !fs.some((f) => f.amount > 0)) return null;
  const t0 = Date.parse(fs[0].date);
  // tous les flux le même jour : aucun taux annuel n'a de sens (la VAN ne dépend pas du taux)
  if (Date.parse(fs[fs.length - 1].date) === t0) return null;
  // bisection robuste sur ]-0,9999 ; 100[ (pas de dépendance au point de départ)
  let lo = -0.9999, hi = 100;
  let flo = npv(lo, fs, t0), fhi = npv(hi, fs, t0);
  // changement de signe strict exigé (VAN nulle partout ou racine hors intervalle → non calculable)
  if (Number.isNaN(flo) || Number.isNaN(fhi) || !(flo * fhi < 0)) return null;
  const scale = fs.reduce((a, f) => a + Math.abs(f.amount), 0);
  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2;
    const fm = npv(mid, fs, t0);
    if (Math.abs(fm) < 1e-9 || hi - lo < 1e-12) return mid;
    if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  // pas de convergence : la VAN au milieu doit être devenue négligeable, sinon null
  const mid = (lo + hi) / 2;
  return Math.abs(npv(mid, fs, t0)) <= 1e-6 * scale ? mid : null;
}

/** Sous-période TWR : valeur juste avant le flux suivant, et flux net entrant dans le portefeuille. */
export type TwrPoint = { date: string; valueBefore: number; inflow: number }; // inflow > 0 = argent ajouté au portefeuille

/** TWR cumulé sur la période (premier point = début, dernier = fin, inflow final ignoré). */
export function twr(points: TwrPoint[]): number | null {
  if (points.length < 2) return null;
  let growth = 1;
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1].valueBefore + points[i - 1].inflow;
    if (start <= 1e-9) { if (points[i].valueBefore > 1e-9) return null; continue; }
    growth *= points[i].valueBefore / start;
  }
  return growth - 1;
}

/** Cumulé sur une période → annualisé (uniquement si la période dépasse un an).
 *  Seuil 366 jours : la période « 1 an » couvre 366 jours quand elle contient un 29 février ; elle n'est
 *  jamais annualisée (même affichage qu'une année ordinaire). */
export function annualize(cumulative: number, days: number): number | null {
  if (days <= 366) return null;
  return Math.pow(1 + cumulative, 365 / days) - 1;
}
/** Taux annualisé (XIRR) → cumulé sur la période. */
export function cumulativeFromAnnual(annual: number, days: number) {
  return Math.pow(1 + annual, days / 365) - 1;
}

export type PeriodKey = "mtd" | "ytd" | "1y" | "3y" | "5y" | "all";
export const PERIOD_LABEL: Record<PeriodKey, string> = { mtd: "Mois en cours", ytd: "Depuis le 1er janvier", "1y": "1 an", "3y": "3 ans", "5y": "5 ans", all: "Depuis le début" };

export function periodStart(key: PeriodKey, now: Date, firstDate: Date | null): Date | null {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  // N ans plus tôt, même jour ; le 29 février devient le 28 (dernier jour du mois), pas le 1er mars
  const yearsBack = (n: number) => new Date(y - n, m, Math.min(d, new Date(y - n, m + 1, 0).getDate()));
  switch (key) {
    case "mtd": return new Date(y, m, 1);
    case "ytd": return new Date(y, 0, 1);
    case "1y": return yearsBack(1);
    case "3y": return yearsBack(3);
    case "5y": return yearsBack(5);
    case "all": return firstDate;
  }
}
