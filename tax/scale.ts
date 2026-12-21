// Barème progressif — module minuscule partagé par le moteur fiscal et l'estimation du salaire (Saisie).
/** Impôt progressif sur un montant (tranches paramétrées). null si une tranche manque. */
export function scale(amount: number, br: (number | null)[], rates: (number | null)[]): number | null {
  if (br.some((b) => b == null) || rates.some((r) => r == null)) return null;
  const b = br as number[]; const r = rates as number[];
  let tax = 0, prev = 0;
  for (let i = 0; i < r.length; i++) {
    const upper = i < b.length ? b[i] : Infinity;
    if (amount > prev) tax += (Math.min(amount, upper) - prev) * r[i] / 100;
    prev = upper;
  }
  return tax;
}
