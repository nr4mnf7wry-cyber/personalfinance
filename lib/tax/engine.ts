// Moteur fiscal : service PUR et déterministe. Entrées : profil fiscal, paramètres versionnés,
// données des autres modules (placements, dettes, budget). Sortie : chaque montant avec sa trace
// (données d'entrée → règle → paramètres → résultat). Aucun taux ni plafond codé ici : tout vient
// de TaxParameter. Un paramètre absent n'est jamais remplacé en silence : la ligne concernée est
// marquée « manquant » et l'estimation est signalée comme incomplète.
//
// Simplifications assumées (affichées dans l'interface, section « Limites du calcul ») :
//  - la répartition fédéral / régional de l'impôt n'est pas recalculée : en Flandre, les
//    additionnels régionaux sont neutres pour le contribuable salarié sans réduction régionale ;
//  - les réductions pour revenus de remplacement, le crédit d'impôt remboursable pour enfants,
//    le bonus logement et la cotisation spéciale de sécurité sociale définitive ne sont pas estimés
//    (paramètres non confirmés) : ils sont signalés quand ils s'appliquent ;
//  - revenus imposés distinctement (arriérés, indemnité de départ) : taux moyen estimé de l'année.
//
// Le calcul est découpé en étapes (lib/tax/engine/*.ts) qui partagent un contexte explicite
// (entrées, paramètres lus, lignes et avertissements accumulés) ; l'ordre des étapes est celui
// de la déclaration et détermine l'ordre des lignes, des avertissements et des paramètres listés.
import { r2 } from "@/lib/num";
import { otherBurden, householdSummary } from "@/lib/tax/engine/burden";
import { Params, type Ctx } from "@/lib/tax/engine/core";
import { personIncomes, realEstateIncome, maintenancePaid } from "@/lib/tax/engine/income";
import { scaleStep, taxableAndQuotient, exemptionAndScale, municipalAndSeparate, creditsStep } from "@/lib/tax/engine/ipp";
import { reductions, homeBonus, workBonus } from "@/lib/tax/engine/reductions";
import type { AppTaxData, Line, PersonResult, TaxResult } from "@/lib/tax/engine/types";
import type { TaxParam } from "@/lib/tax/params";
import { isJoint, type TaxProfile } from "@/lib/tax/profile";

export * from "@/lib/tax/engine/types";
export const emptyAppData = (): AppTaxData => ({
  pensionSavingsFromInvestments: null, dividends: null, regulatedInterest: [], otherInterest: null, tob: null, reynders: null, cgt: null,
  securitiesAccountValue: null, unrealizedGain: null, employerEquity: null, loans: [], expensesByCategory: {}, tobByMonth: Array(12).fill(0),
});

export { scale } from "@/lib/tax/scale";

// ───────────────────────── Calcul ─────────────────────────
export function computeTax(profile: TaxProfile, params: TaxParam[], incomeYear: number, app: AppTaxData, opts: { skipMarginal?: boolean; noQuotient?: boolean } = {}): TaxResult {
  const P = new Params(params, incomeYear, profile.allowProvisional);
  const lines: Line[] = [];
  const warnings: { text: string; step?: string }[] = [];
  const region = profile.region ?? "";
  const joint = isJoint(profile);
  if (joint == null && profile.persons.length === 2) warnings.push({ text: "Imposition commune ou distincte incertaine : complétez l'état civil.", step: "situation" });
  if (profile.marital === "married" || profile.marital === "legal_cohab") {
    if (profile.persons.length < 2 && profile.statusChangedThisYear !== true) warnings.push({ text: "Marié(e) ou cohabitant(e) légal(e) : ajoutez votre partenaire pour une imposition commune correcte.", step: "situation" });
  }
  const isJointCalc = joint === true;
  const ctx: Ctx = { profile, params, incomeYear, app, P, lines, warnings, region, isJointCalc, noQuotient: opts.noQuotient };

  const sc = scaleStep(ctx);
  const pr = personIncomes(ctx);
  const { idx, realEstateTotal } = realEstateIncome(ctx, pr);
  const maintDeduct = maintenancePaid(ctx, pr);
  taxableAndQuotient(ctx, pr, maintDeduct);
  const { base, supHolder } = exemptionAndScale(ctx, pr, sc);
  reductions(ctx, pr, supHolder);
  homeBonus(ctx, pr);
  workBonus(ctx, pr);
  const { muni, ippTotal } = municipalAndSeparate(ctx, pr);
  const { credits, increase, result } = creditsStep(ctx, pr, ippTotal);
  // Quotient conjugal : jamais appliqué s'il augmente l'impôt (SPF Finances, « Mariage et cohabitation »)
  if (!opts.noQuotient && pr.some((p) => p.quotientIn > 0)) {
    const alt = computeTax(profile, params, incomeYear, app, { ...opts, noQuotient: true }); if (alt.ipp.total < r2(ippTotal + (increase ?? 0)) - 0.005) return alt;
  }
  const { burden, sscTot, regMissing, veh } = otherBurden(ctx, pr, { idx, muni, ippTotal, increase });
  const { totalBurden, grossIncome, indirect, alreadyPaid, stillDue, monthly, waterfall } = householdSummary(ctx, pr, { burden, realEstateTotal, regMissing, veh, maintDeduct, credits, result });
  const marginalRate = opts.skipMarginal ? null : marginal(ctx, pr, ippTotal + sscTot);

  const used = Array.from(P.used.values());
  // incomplet : un revenu ou un calcul manquant, une réduction ou une ligne de placements non estimée
  // faute de paramètre, ou des ventes laissées hors du calcul des plus-values
  const complete = sc.scaleOk && base.v != null && muni != null
    && !lines.some((l) => l.amount == null && (l.section === "revenus" || l.section === "calcul" || ((l.section === "deductions" || l.section === "placements") && l.status === "manquant")))
    && !(app.cgt?.incomplete?.length);
  const dl = P.get("ipp.assessment_deadline_mmdd");
  const assessmentBy = dl.v != null ? `${String(Math.round(dl.v) % 100).padStart(2, "0")}/${String(Math.floor(dl.v / 100)).padStart(2, "0")}/${incomeYear + 2}` : null;

  return {
    incomeYear, assessmentYear: incomeYear + 1, joint, complete, provisional: P.provisional,
    persons: pr, lines, ipp: { total: r2(ippTotal + (increase ?? 0)), credits: r2(credits), result: r2(result), municipalMissing: muni == null },
    burden, totalBurden: r2(totalBurden), grossIncome: r2(grossIncome), averageRate: grossIncome > 0 ? (totalBurden - indirect) / grossIncome * 100 : null,
    marginalRate, netDisposable: r2(grossIncome - (totalBurden - indirect)), alreadyPaid: r2(alreadyPaid), stillDue: r2(stillDue),
    waterfall, monthly: monthly.map((m) => ({ ...m, paid: r2(m.paid), projected: r2(m.projected) })), warnings,
    params: used, toCheck: used.filter((u) => u.status !== "checked").length, missingParams: Array.from(P.missing), assessmentBy,
  };
}

/** Taux marginal : impact de +100 € de rémunération brute sur l'impôt et les cotisations */
function marginal(ctx: Ctx, pr: PersonResult[], before: number): number | null {
  const { profile, params, incomeYear, app, P } = ctx;
  const i0 = profile.persons.findIndex((p) => p.employee?.grossTaxable != null);
  if (i0 < 0) return null;
  const clone: TaxProfile = JSON.parse(JSON.stringify(profile));
  const e = clone.persons[i0].employee!; const f = pr[i0].factor;
  e.grossTaxable = e.grossTaxable! + 100 / f;
  if (e.socialContrib != null) { const rate = P.get("ssc.employee.rate").v; if (rate != null) e.socialContrib += (100 / f) * rate / 100; }
  const alt = computeTax(clone, params, incomeYear, app, { skipMarginal: true });
  const after = alt.ipp.total + (alt.burden.find((b) => b.key === "ssc")?.amount ?? 0);
  return (after - before) / 100 * 100;
}

/** Différences entre deux calculs, ligne par ligne (journal « ce qui a changé »). */
export function diffResults(prev: { lines: { id: string; label: string; amount: number | null }[]; result: number; totalBurden: number } | null, cur: TaxResult) {
  if (!prev) return [];
  const out: { label: string; before: number | null; after: number | null; delta: number }[] = [];
  const pm = new Map(prev.lines.map((l) => [l.id, l]));
  for (const l of cur.lines) {
    const p = pm.get(l.id); const before = p?.amount ?? null, after = l.amount;
    const d = (after ?? 0) - (before ?? 0);
    if (Math.abs(d) >= 1 || (before == null) !== (after == null)) out.push({ label: l.label, before, after, delta: Math.round(d) });
    pm.delete(l.id);
  }
  for (const p of Array.from(pm.values())) if (p.amount != null && Math.abs(p.amount) >= 1) out.push({ label: p.label, before: p.amount, after: null, delta: -Math.round(p.amount) });
  return out.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 12);
}

/** Résumé persistant d'un calcul (pour l'historique, chiffré côté serveur). */
export const summarize = (r: TaxResult) => ({ lines: r.lines.map((l) => ({ id: l.id, label: l.label, amount: l.amount })), result: r.ipp.result, totalBurden: r.totalBurden, complete: r.complete });

/** Empreinte des entrées (détection d'un changement) — FNV-1a, sans dépendance. */
export function hashInputs(x: unknown): string {
  const s = JSON.stringify(x); let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
