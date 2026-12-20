// Coûts : frais courants (TER/OCF) et effet à long terme. Hypothèses explicites.

/** Coût annuel estimé des frais courants : Σ valeur × TER. Les positions sans TER sont listées. */
export function annualFundCosts(items: { key: string; valueEur: number | null; ter: number | null | undefined }[]) {
  let total = 0, base = 0;
  const missingTer: string[] = [];
  for (const i of items) {
    if (i.valueEur == null) continue;
    if (i.ter == null) { missingTer.push(i.key); continue; }
    total += i.valueEur * (i.ter / 100);
    base += i.valueEur;
  }
  return { totalEur: total, weightedTerPct: base > 0 ? (total / base) * 100 : null, missingTer };
}

/**
 * Effet des frais courants sur la valeur finale : capital initial + versement mensuel,
 * rendement brut annuel constant, frais retranchés du rendement. Projection déterministe.
 */
export function feeDrag(p: { initial: number; monthly: number; years: number; grossReturnPct: number; terPct: number }) {
  const fv = (annual: number) => {
    const r = Math.pow(1 + annual, 1 / 12) - 1;
    let v = p.initial;
    for (let m = 0; m < Math.round(p.years * 12); m++) v = v * (1 + r) + p.monthly;
    return v;
  };
  const gross = fv(p.grossReturnPct / 100);
  const net = fv((1 + p.grossReturnPct / 100) * (1 - p.terPct / 100) - 1);
  return { withoutFees: gross, withFees: net, cost: gross - net };
}
