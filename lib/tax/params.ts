// Module fiscal : lit des paramètres versionnés (année de revenus, source, date de vérification).
// Aucun taux, plafond ni date n'est codé en dur. Paramètre absent pour l'année : avertissement,
// jamais de reprise silencieuse de l'année précédente.
export type TaxParam = { key: string; incomeYear: number; region: string; value: number | null; unit: string; label: string; sourceLabel: string; sourceUrl: string; checkedAt: string | null; status: string; note?: string | null };

export type ParamResult =
  | { ok: true; value: number; param: TaxParam; verified: boolean }
  | { ok: false; reason: string; param?: TaxParam };

export function getParam(params: TaxParam[], key: string, incomeYear: number, region = ""): ParamResult {
  const p = params.find((x) => x.key === key && x.incomeYear === incomeYear && x.region === region);
  if (!p) return { ok: false, reason: `Paramètre « ${key} » absent pour les revenus ${incomeYear}.` };
  if (p.value == null) return { ok: false, reason: `${p.label} : montant ${incomeYear} non encore vérifié.`, param: p };
  return { ok: true, value: p.value, param: p, verified: p.status === "checked" };
}

/** Année ouverte d'office : la plus récente dont le barème de l'impôt est publié (en janvier, encore l'année passée). */
export function defaultTaxYear(params: TaxParam[], now: number): number {
  const has = (y: number) => ["ipp.rate1", "ipp.bracket1.upper"].every((k) => getParam(params, k, y).ok);
  return Math.max(...params.filter((p) => p.key === "ipp.rate1" && p.incomeYear <= now && has(p.incomeYear)).map((p) => p.incomeYear), 0) || now;
}

/** Épargne-pension : versements de l'année face au plafond du régime choisi. */
export function pensionSavingsStatus(params: TaxParam[], incomeYear: number, contributed: number, regime: "30" | "25") {
  const ceiling = getParam(params, `pension.ceiling_${regime}`, incomeYear);
  const rate = getParam(params, `pension.rate_${regime}`, incomeYear);
  if (!ceiling.ok || !rate.ok) {
    return { ok: false as const, reason: (!ceiling.ok ? ceiling.reason : (rate as any).reason) as string };
  }
  const eligible = Math.min(contributed, ceiling.value);
  return {
    ok: true as const,
    ceiling: ceiling.value,
    ratePct: rate.value,
    contributed,
    remaining: Math.max(ceiling.value - contributed, 0),
    over: Math.max(contributed - ceiling.value, 0),
    estimatedBenefit: eligible * (rate.value / 100),
    verified: ceiling.verified && rate.verified,
    params: [ceiling.param, rate.param],
  };
}

/** Compare les deux régimes pour un montant versé (aide au choix, pas un conseil). */
export function bestPensionRegime(params: TaxParam[], incomeYear: number, contributed: number) {
  const a = pensionSavingsStatus(params, incomeYear, contributed, "30");
  const b = pensionSavingsStatus(params, incomeYear, contributed, "25");
  if (!a.ok || !b.ok) return null;
  return a.estimatedBenefit >= b.estimatedBenefit ? { regime: "30" as const, a, b } : { regime: "25" as const, a, b };
}

/** Date limite de l'année (paramètre mmdd) → Date, ou null si absent. */
export function deadline(params: TaxParam[], key: string, incomeYear: number): Date | null {
  const r = getParam(params, key, incomeYear);
  if (!r.ok) return null;
  const mmdd = Math.round(r.value);
  return new Date(incomeYear, Math.floor(mmdd / 100) - 1, mmdd % 100);
}
