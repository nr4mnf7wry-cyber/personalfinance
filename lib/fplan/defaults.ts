// Hypothèses externes par défaut du plan pluriannuel, SOURCÉES et datées (Paramètres › Hypothèses de planification).
// Règle : uniquement des valeurs lues sur une page officielle effectivement ouverte ; sinon null (« à compléter »)
// avec une indication. Jamais de valeur inventée ni reprise d'une autre année. Contrôlé le 29/12/2026.
//
// Pages non consultables au contrôle (valeurs laissées à null) :
// - Bureau fédéral du Plan, prévisions mensuelles d'inflation (01/12/2026) : la page de données refuse la lecture
//   automatique — https://www.plan.be/fr/donn%C3%A9es/indice-des-prix-la-consommation-previsions
// - Statbel, indice des prix et indice santé : page protégée par une vérification anti-robot (non contournée).

export const CHECKED_DATE = "2026-12-29";

export type SourcedValue = {
  value: number | null;        // % ; null = à compléter
  year: number;
  month?: number | null;
  sourceLabel: string | null;
  sourceUrl: string | null;    // page réellement ouverte
  sourceDate: string | null;   // date de publication (AAAA-MM-JJ)
  checkedDate: string;         // date du contrôle
  hint?: string;               // ce qu'il faut compléter, et où
};

const BFP_MIDTERM = {
  sourceLabel: "Bureau fédéral du Plan — Perspectives économiques 2026-2031 (juin 2026)",
  sourceUrl: "https://www.plan.be/fr/publications/des-perspectives-economiques-et-budgetaires",
  sourceDate: "2026-06-12",
  checkedDate: CHECKED_DATE,
};
const BFP_MONTHLY_URL = "https://www.plan.be/fr/donn%C3%A9es/indice-des-prix-la-consommation-previsions";
const MONTHLY_HINT = "Prévision mensuelle plus récente du Bureau fédéral du Plan (01/12/2026) non consultable au contrôle : à vérifier.";

const bfp = (year: number, value: number): SourcedValue => ({ value, year, ...BFP_MIDTERM, hint: MONTHLY_HINT });

/** Inflation générale prévue (indice national des prix à la consommation, % annuel moyen). */
export const INFLATION_FORECAST: SourcedValue[] = [
  bfp(2026, 3.4), bfp(2027, 2.9), bfp(2028, 2.3), bfp(2029, 1.8), bfp(2030, 1.7), bfp(2031, 1.7),
];

/** Indice santé prévu (% annuel moyen) : référence de l'indexation des salaires, allocations et loyers. */
export const HEALTH_INDEX_FORECAST: SourcedValue[] = [
  bfp(2026, 3.2), bfp(2027, 3.1), bfp(2028, 2.2), bfp(2029, 1.8), bfp(2030, 1.8), bfp(2031, 1.7),
];

/** Inflation 2026 constatée (Statbel) : non consultée (vérification anti-robot). */
export const INFLATION_ACTUAL_2026: SourcedValue = {
  value: null, year: 2026, sourceLabel: null, sourceUrl: null, sourceDate: null, checkedDate: CHECKED_DATE,
  hint: "Inflation moyenne 2026 publiée par Statbel (indice des prix à la consommation de décembre 2026) : à compléter.",
};

/** Prochain dépassement de l'indice pivot (mois) : publié dans la prévision mensuelle, non consultée. */
export const PIVOT_OVERSHOOT: SourcedValue = {
  value: null, year: 2027, month: null, sourceLabel: "Bureau fédéral du Plan — prévisions d'inflation", sourceUrl: BFP_MONTHLY_URL, sourceDate: null, checkedDate: CHECKED_DATE,
  hint: "Mois du prochain dépassement de l'indice pivot : voir la prévision mensuelle du Bureau fédéral du Plan.",
};

/** Inflation par catégorie : aucune ventilation officielle (énergie, alimentation) trouvée sur les pages ouvertes. */
export const CATEGORY_INFLATION: Record<"energie" | "alimentation", SourcedValue[]> = { energie: [], alimentation: [] };

/** Indexation des salaires : dépend de la commission paritaire (mois, %, mécanisme) — jamais déduite par défaut. */
export const WAGE_INDEXATION_HINT =
  "Dépend de votre commission paritaire (ex. CP 200 : indexation en janvier). Indiquez le % et le mois ; indice santé prévu en repère.";

/** Même forme que `Driver` de lib/fplan/types.ts, plus l'indication « à compléter ». */
export type DefaultDriver = {
  type: "indexation" | "inflation";
  year: number; value: number | null; month: number | null; target: string | null;
  source: { label: string; url?: string; date: string } | null;
  checkedDate: string; hint?: string;
};

const asSource = (v: SourcedValue) => (v.sourceLabel && v.sourceDate ? { label: v.sourceLabel, url: v.sourceUrl ?? undefined, date: v.sourceDate } : null);

/**
 * Hypothèses par défaut d'une année de plan (planYear = N+1) pour planYear … planYear+horizon-1 :
 * inflation générale sourcée (null au-delà des années publiées) et indexation salariale à compléter.
 */
export function defaultDrivers(planYear: number, horizon: number): DefaultDriver[] {
  const out: DefaultDriver[] = [];
  for (let year = planYear; year < planYear + horizon; year++) {
    const inf = INFLATION_FORECAST.find((v) => v.year === year);
    out.push(inf
      ? { type: "inflation", year, value: inf.value, month: null, target: null, source: asSource(inf), checkedDate: inf.checkedDate, hint: inf.hint }
      : { type: "inflation", year, value: null, month: null, target: null, source: null, checkedDate: CHECKED_DATE, hint: "Année non couverte par les prévisions publiées : à compléter." });
    out.push({ type: "indexation", year, value: null, month: null, target: null, source: null, checkedDate: CHECKED_DATE, hint: WAGE_INDEXATION_HINT });
  }
  return out;
}

/** Repère affiché à côté de l'indexation : indice santé prévu pour l'année (ou null). */
export const healthIndexFor = (year: number): SourcedValue | null => HEALTH_INDEX_FORECAST.find((v) => v.year === year) ?? null;
