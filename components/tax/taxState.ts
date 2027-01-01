import type { TaxResult } from "@/lib/tax/engine";

/** Barème de l'année pas encore publié : aucun impôt calculé, donc ni remboursement ni supplément. */
export const noScale = (r: TaxResult) => r.missingParams.some((k) => /ipp\.(rate|bracket)/.test(k));
/** Profil incomplet sans impôt calculé : pas de « 0 € » trompeur, on invite à compléter. */
export const isUnknown = (r: TaxResult) => noScale(r) || (!r.complete && Math.abs(r.ipp.total) < 0.5 && Math.abs(r.ipp.result) < 0.5);
