// Totaux du mois (InputClient) : ajustement automatique et contrôle du mois — UNE seule équation pour les deux.
//
//   solde de fin attendu = solde de début + revenus de base − dépenses fixes − dépenses variables − ajustement − investi net
//
// Base de revenus : les revenus du MOIS PRÉCÉDENT (le salaire versé en fin de mois finance le mois suivant).
// C'est la base historique du contrôle mensuel (« + Revenus de <mois précédent> ») ; l'ajustement la reprend
// pour que, avec une catégorie d'ajustement, le contrôle tombe toujours juste (écart 0).
// L'argent investi (bourse, non coté) sort du compte sans être une dépense : il est déduit, jamais compté en ajustement.
export type MonthFlows = {
  startBalance: number | null; endBalance: number | null; // null = solde non saisi
  revenueBase: number;                                     // revenus du mois précédent
  fixes: number; variables: number;                        // dépenses saisies, HORS catégorie d'ajustement
  invested: number | null;                                 // investi net du mois ; null = pas encore connu (lecture en cours ou en échec)
};
const r2 = (x: number) => Math.round(x * 100) / 100;

/** Montant de la catégorie d'ajustement ; null (aucune ligne enregistrée) tant qu'un solde ou l'investi du mois manque. */
export function adjustmentOf(f: MonthFlows): number | null {
  if (f.startBalance == null || f.endBalance == null || f.invested == null) return null;
  return r2(f.startBalance + f.revenueBase - f.fixes - f.variables - f.invested - f.endBalance);
}

/** Contrôle du mois ; null tant qu'un solde ou l'investi du mois manque. */
export function monthCheck(f: MonthFlows, adjustment: number | null) {
  if (f.startBalance == null || f.endBalance == null || f.invested == null) return null;
  const expenses = f.fixes + f.variables + (adjustment ?? 0);
  const beforeInvest = f.startBalance + f.revenueBase - expenses;
  const expectedEnd = beforeInvest - f.invested;
  return { expenses, beforeInvest, expectedEnd, gap: r2(f.endBalance - expectedEnd) };
}

/** Résultat d'un enregistrement du mois : les DEUX réponses (montants et soldes) doivent être OK. */
export async function saveOutcome(entries: Response | null, balances: Response | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const err = async (r: Response | null, what: string) => `${what} non enregistrés : ${(await r?.json().catch(() => null))?.error ?? "erreur réseau ou serveur"}`;
  if (!entries?.ok) return { ok: false, error: await err(entries, "Montants") };
  if (!balances?.ok) return { ok: false, error: await err(balances, "Soldes") };
  return { ok: true };
}

/** Création d'une catégorie pendant l'import Excel : seul un 409 signifie « déjà présente ». */
export function categoryCreateOutcome(r: Response | null): "created" | "exists" | "error" {
  if (r?.ok) return "created";
  return r?.status === 409 ? "exists" : "error";
}
