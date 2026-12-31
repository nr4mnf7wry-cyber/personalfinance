// Plan pluriannuel — quelle année de plan lire, et quand inviter à préparer la suivante (pur, testé : tests/plan-D.test.ts).
import { activeVersion, type VersionSummary } from "@/lib/hooks/usePlanData";

type Today = { year: number; month: number };

/**
 * Année du plan qui alimente Objectifs et Projection (année de plan = première année planifiée) :
 *  plan actif de l'an prochain → l'an prochain ; sinon plan actif de l'année en cours → l'année en cours ;
 *  sinon, à partir du mois de préparation (réglages) → l'an prochain (plan de référence en préparation), avant → l'année en cours.
 */
export function goalPlanYear(versions: VersionSummary[] | null, today: Today, planningMonth: number | null | undefined): number {
  const Y = today.year;
  if (versions && activeVersion(versions, Y + 1)) return Y + 1;
  if (versions && activeVersion(versions, Y)) return Y;
  return today.month >= (planningMonth ?? 10) ? Y + 1 : Y;
}

/** Invitation discrète « Préparer le plan … » : du mois de préparation à décembre, le plan N+1 tant qu'il n'est pas actif ;
 *  plus tôt dans l'année, celui de l'année en cours s'il n'existe pas (compte ouvert en janvier, plan oublié). */
export function preparePlanYear(versions: VersionSummary[] | null, today: Today, planningMonth: number | null | undefined): number | null {
  if (!versions || planningMonth == null) return null;
  if (today.month < planningMonth) return activeVersion(versions, today.year) ? null : today.year;
  return activeVersion(versions, today.year + 1) ? null : today.year + 1;
}
