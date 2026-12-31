// Plan pluriannuel — traces de calcul (tiroirs) et drapeaux (pur).
//  Un drapeau est un code stable « type[:détail] » : l'interface le traduit en badge (Incomplet, Estimé…) via FLAG_LABEL,
//  sans analyser de texte libre. Les libellés d'étapes sont déjà en français (sentence case).
import { MONTH_SHORT } from "@/lib/budget/categories";
import { formatPctSmart, formatNumber } from "@/lib/format";
import type { Explain, ExplainStep } from "@/lib/fplan/types";
import { monthKey } from "@/lib/month";

/** Codes de drapeaux (le détail après « : » est un mois AAAA-MM, une année ou une clé). */
export const FLAG_LABEL: Record<string, string> = {
  incomplete: "Données incomplètes",
  manual_year: "Écrit à la main",
  missing_month: "Mois manquant estimé",
  no_data: "Aucune donnée exploitable",
  schedule_empty_run_rate: "Aucune échéance : estimé au rythme moyen",
  run_rate_first_year: "Première année : rythme moyen à la place",
  run_rate_short: "Moins de mois que prévu pour le rythme moyen",
  filled_run_rate: "Mois de l'an passé manquant : rythme moyen",
  seasonal_ratio_unavailable: "Ratio de l'année indisponible : 1,0",
  seasonality_off: "Saisonnalité désactivée : rythme moyen",
  manual_missing: "Montant restant à saisir",
  recurring_ignored: "Montants récurrents ignorés (méthode non « échéancier »)",
  driver_missing: "Hypothèse à compléter",
  driver_month_missing: "Mois d'application à compléter (janvier retenu)",
  carry_over_unknown: "Hypothèse de l'année précédente inconnue : report ignoré",
  event_past: "Événement déjà dans le réel",
  event_amount_missing: "Montant de l'événement à compléter",
  goal_target_missing: "Montant cible manquant",
  goal_date_missing: "Échéance manquante",
  goal_current_missing: "Montant actuel inconnu",
  tax_unknown: "Résultat fiscal inconnu",
  carried_forward: "Reconduit de l'année précédente",
  base_unknown: "Base inconnue",
  phasing_fallback_even: "Répartition uniforme à la place",
  aggregate_override_ignored: "Ligne de regroupement : modification ignorée",
};
export const flagCode = (f: string) => f.split(":")[0];

export const newExplain = (): Explain => ({ steps: [], monthsUsed: [], flags: [] });
export function step(e: Explain, label: string, value: number | null): ExplainStep { const s = { label, value }; e.steps.push(s); return s; }
export function flag(e: Explain, f: string) { if (!e.flags.includes(f)) e.flags.push(f); }
export function markMonth(e: Explain, y: number, m: number) { const k = monthKey(y, m); if (!e.monthsUsed.includes(k)) e.monthsUsed.push(k); }

/** « janv. » */
export const monthShort = (m: number) => MONTH_SHORT[m - 1] ?? String(m);
/** « janv.–juin 2026 » */
export const monthRange = (y: number, from: number, to: number) => (from > to ? `aucun mois ${y}` : from === to ? `${monthShort(from)} ${y}` : `${monthShort(from)}–${monthShort(to)} ${y}`);
/** « +2 % » / « −5 % » (valeur en %) */
export const pctLabel = (v: number) => (v > 0 ? "+" : "") + formatPctSmart(v, 2);
export const factorLabel = (f: number) => formatNumber(f, 4);
