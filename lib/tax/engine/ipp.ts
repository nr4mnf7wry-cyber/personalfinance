// Étapes de l'impôt des personnes physiques : barème, revenu imposable, quotient conjugal,
// quotité exemptée, additionnels communaux, précomptes et versements (réductions : reductions.ts).
import { r2 } from "@/lib/num";
import { ageOf, marginalBracket, ps, statusOf, sum, type Ctx, type Params } from "@/lib/tax/engine/core";
import type { PersonResult, UsedParam } from "@/lib/tax/engine/types";
import { scale } from "@/lib/tax/scale";

export type ScaleCtx = { scaleParams: UsedParam[]; brV: (number | null)[]; rtV: (number | null)[]; scaleOk: boolean; tax: (x: number) => number };

/** Barème : tranches et taux de l'année. */
export function scaleStep(ctx: Ctx): ScaleCtx {
  const { P, warnings } = ctx;
  const br = [P.get("ipp.bracket1.upper"), P.get("ipp.bracket2.upper"), P.get("ipp.bracket3.upper")];
  const rt = [P.get("ipp.rate1"), P.get("ipp.rate2"), P.get("ipp.rate3"), P.get("ipp.rate4")];
  const scaleParams = ps(...br, ...rt);
  const brV = br.map((x) => x.v), rtV = rt.map((x) => x.v);
  const scaleOk = !brV.some((x) => x == null) && !rtV.some((x) => x == null);
  if (!scaleOk) warnings.push({ text: "Barème de l'impôt incomplet pour cette année : impôt non calculable." });
  const tax = (x: number) => scale(Math.max(x, 0), brV, rtV) ?? 0;
  return { scaleParams, brV, rtV, scaleOk, tax };
}

/** Supplément de quotité exemptée pour n enfants (total, paramètres 1..4 + par enfant au-delà). */
function childSupplement(n: number, P: Params): { v: number | null; used: UsedParam[] } {
  if (n <= 0) return { v: 0, used: [] };
  const c = [P.get("ipp.tfs.child1"), P.get("ipp.tfs.child2"), P.get("ipp.tfs.child3"), P.get("ipp.tfs.child4")];
  const extra = P.get("ipp.tfs.child_extra");
  const used = ps(...c, extra);
  const whole = Math.floor(n);
  const at = (k: number): number | null => {
    if (k <= 0) return 0;
    if (k <= 4) return c[k - 1].v;
    return c[3].v == null || extra.v == null ? null : c[3].v + (k - 4) * extra.v;
  };
  const a = at(whole), b = at(whole + 1);
  if (a == null || (n !== whole && b == null)) return { v: null, used };
  // fraction = enfants en coparentage (moitié de l'augmentation qu'ils apportent)
  return { v: a + (n - whole) * ((b ?? a) - a), used };
}

/** ── 2-3. Revenu imposable et quotient conjugal */
export function taxableAndQuotient(ctx: Ctx, pr: PersonResult[], maintDeduct: number[]) {
  const { profile, P, lines, warnings, isJointCalc } = ctx;
  pr.forEach((p, i) => { p.taxable = Math.max(p.netProfessional + p.realEstate + p.replacement + p.other - maintDeduct[i], 0); });
  if (isJointCalc && pr.length === 2) {
    const qr = P.get("ipp.quotient.rate"), qm = P.get("ipp.quotient.max");
    const lo = pr[0].netProfessional <= pr[1].netProfessional ? 0 : 1, hi = 1 - lo;
    const total = pr[0].netProfessional + pr[1].netProfessional;
    if (ctx.noQuotient) {
      if (qr.v != null && qm.v != null) lines.push({ id: "quotient", section: "calcul", label: "Quotient conjugal", amount: 0, status: statusOf(ps(qr, qm), "calcule"), treatment: "Non appliqué", source: "Calcul", rule: "Il augmenterait l'impôt du couple : la loi ne l'applique pas dans ce cas", inputs: [], params: ps(qr, qm) });
    } else if (qr.v != null && qm.v != null && total > 0) {
      const q = Math.max(Math.min(total * qr.v / 100 - pr[lo].netProfessional, qm.v), 0);
      if (q > 0 && profile.persons[hi].employee == null && profile.persons[hi].selfEmployed == null) { /* pas de revenu professionnel : rien à transférer */ }
      else if (q > 0) {
        pr[hi].taxable -= q; pr[lo].taxable += q; pr[lo].quotientIn = q; pr[hi].quotientIn = -q;
        lines.push({ id: "quotient", section: "calcul", label: "Quotient conjugal", amount: r2(q), status: statusOf(ps(qr, qm), "calcule"), treatment: `Revenu transféré de ${pr[hi].label} vers ${pr[lo].label}`, source: "Calcul", rule: `min(${qr.v} % × revenus professionnels du couple − revenus du partenaire, ${qm.v} €)`, inputs: [{ label: "Revenus professionnels du couple", value: r2(total), source: "Calcul" }], params: ps(qr, qm) });
      }
    } else if (qr.v == null || qm.v == null) warnings.push({ text: "Quotient conjugal non calculé (paramètre manquant)." });
  }
}

/** ── 4-5. Barème et quotité exemptée (suppléments pour personnes à charge au titulaire désigné). */
export function exemptionAndScale(ctx: Ctx, pr: PersonResult[], sc: ScaleCtx) {
  const { profile, P, lines, warnings, incomeYear, isJointCalc } = ctx;
  const { scaleParams, brV, rtV, scaleOk, tax } = sc;
  const base = P.get("ipp.tfs.base"), disabledP = P.get("ipp.tfs.disabled");
  const maxRes = P.get("ipp.dependant.max_resources_child");
  const eligibleKids = profile.dependants.filter((d) => d.kind === "child").filter((d) => {
    if (d.netResources != null && maxRes.v != null && d.netResources > maxRes.v) { warnings.push({ text: `${d.label || "Enfant"} : ressources au-delà du plafond, pas à charge fiscalement.`, step: "situation" }); return false; }
    return true;
  });
  const kidCount = eligibleKids.reduce((a, d) => a + (d.coParenting ? 0.5 : 1) * (d.disabled ? 2 : 1), 0);
  const kids = childSupplement(kidCount, P);
  const under3 = P.get("ipp.tfs.child_under3");
  const nUnder3 = eligibleKids.filter((d) => { const a = ageOf(d, incomeYear); return a != null && a < 3 && !(d.childcarePaid && d.childcarePaid > 0); }).length;
  const others = profile.dependants.filter((d) => d.kind !== "child");
  const otherP = P.get("ipp.tfs.other_dependant"), parentP = P.get("ipp.tfs.parent66");
  let otherSupp = 0; let otherMissing = false;
  for (const d of others) { const v = d.kind === "parent66" ? parentP.v : otherP.v; if (v == null) otherMissing = true; else otherSupp += v * (d.disabled ? 2 : 1); }
  if (otherMissing) warnings.push({ text: "Autres personnes à charge : supplément non confirmé pour cette année, non inclus (impôt surestimé).", step: "situation" });
  const sp = P.get("ipp.tfs.single_parent");
  const singleParentSupp = !isJointCalc && profile.singleParent && eligibleKids.length > 0 ? sp.v : 0;
  const depSupp = (kids.v ?? 0) + nUnder3 * (under3.v ?? 0) + otherSupp + (singleParentSupp ?? 0);
  if (kids.v == null && kidCount > 0) warnings.push({ text: "Suppléments pour enfants : paramètre manquant." });
  const supHolder = pr.length === 2 && isJointCalc ? (pr[0].taxable >= pr[1].taxable ? 0 : 1) : 0;

  pr.forEach((p, i) => {
    const who = pr.length > 1 ? ` — ${p.label}` : "";
    p.scaleTax = scaleOk ? tax(p.taxable) : 0;
    const tfs = (base.v ?? 0) + (profile.persons[i].disabled && disabledP.v != null ? disabledP.v : 0) + (i === supHolder ? depSupp : 0);
    p.tfs = tfs;
    // quotité exemptée imposée aux taux des tranches en commençant par la plus basse
    p.tfsReduction = scaleOk ? Math.min(tax(tfs), p.scaleTax) : 0;
    p.basicTax = Math.max(p.scaleTax - p.tfsReduction, 0);
    p.marginalBracketPct = scaleOk ? marginalBracket(p.taxable, brV as number[], rtV as number[]) : null;
    lines.push({ id: `taxable${i}`, section: "calcul", label: `Revenu imposable globalement${who}`, amount: r2(p.taxable), status: "calcule", treatment: "Base du barème", source: "Calcul", rule: "Revenus professionnels nets + immobiliers + remplacement + divers − dépenses déductibles ± quotient conjugal", inputs: [{ label: "Professionnels nets", value: r2(p.netProfessional), source: "Calcul" }, { label: "Immobiliers", value: r2(p.realEstate), source: "Calcul" }, { label: "Quotient conjugal", value: r2(p.quotientIn), source: "Calcul" }], params: [], person: i });
    lines.push({ id: `scale${i}`, section: "calcul", label: `Impôt selon le barème${who}`, amount: r2(p.scaleTax), status: statusOf(scaleParams, "calcule"), treatment: "Barème progressif par tranches", source: "Calcul", rule: `Tranches ${brV.map((b) => b ?? "?").join(" / ")} € aux taux ${rtV.map((r) => r ?? "?").join(" / ")} %`, inputs: [{ label: "Revenu imposable", value: r2(p.taxable), source: "Calcul" }], params: scaleParams, person: i });
    const tfsParams: UsedParam[] = [...ps(base)];
    if (profile.persons[i].disabled) tfsParams.push(...ps(disabledP));
    if (i === supHolder) { if (kidCount > 0) tfsParams.push(...kids.used); if (nUnder3) tfsParams.push(...ps(under3)); if (singleParentSupp) tfsParams.push(...ps(sp)); }
    lines.push({ id: `tfs${i}`, section: "calcul", label: `Quotité exemptée d'impôt${who}`, amount: r2(-p.tfsReduction), status: statusOf(tfsParams, "calcule"), treatment: "Réduit l'impôt", source: "Calcul",
      rule: `Quotité de ${r2(tfs)} € imposée aux taux des tranches les plus basses${i === supHolder && depSupp ? ` (dont suppléments personnes à charge ${r2(depSupp)} €)` : ""}${tfs > p.taxable ? " ; quotité supérieure au revenu : l'excédent n'est pas récupéré (crédit d'impôt pour enfants non estimé)" : ""}`,
      inputs: [{ label: "Quotité de base", value: base.v, source: "Paramètre" }, ...(i === supHolder && kidCount ? [{ label: "Enfants à charge (coparentage = ½, handicap = ×2)", value: kidCount, source: "Profil fiscal" }] : [])], params: tfsParams, person: i });
    if (tfs > p.taxable && i === supHolder && kidCount > 0) warnings.push({ text: "Revenu trop faible pour utiliser tout le supplément enfants : le crédit d'impôt remboursable n'est pas estimé." });
  });
  if (base.v == null) warnings.push({ text: "Quotité exemptée de base manquante pour cette année." });
  return { base, supHolder };
}

/** ── 7-8. Revenus distincts et additionnels communaux */
export function municipalAndSeparate(ctx: Ctx, pr: PersonResult[]) {
  const { profile, lines, warnings } = ctx;
  const muni = profile.municipalRate;
  pr.forEach((p, i) => {
    p.afterReductions = Math.max(p.basicTax - p.reductions - p.workBonus, 0);
    const e = profile.persons[i].employee;
    const sepBase = (e?.arrears ?? 0) + (e?.severance ?? 0);
    const avg = p.taxable > 0 ? p.afterReductions / p.taxable : 0;
    p.separate = sepBase * avg;
    if (sepBase > 0) lines.push({ id: `septax${i}`, section: "calcul", label: `Impôt sur revenus imposés distinctement${pr.length > 1 ? ` — ${p.label}` : ""}`, amount: r2(p.separate), status: "estime", treatment: "Taux moyen de l'année (approximation)", source: "Calcul", rule: `Montant × taux moyen (${(avg * 100).toFixed(1)} %)`, inputs: [{ label: "Montant", value: sepBase, source: "Profil fiscal" }], params: [], person: i });
    p.municipal = muni == null ? null : (p.afterReductions + p.separate) * muni / 100;
    p.total = p.afterReductions + p.separate + (p.municipal ?? 0);
  });
  if (muni == null) warnings.push({ text: "Taux additionnel communal non renseigné : additionnels communaux non inclus (impôt sous-estimé).", step: "situation" });
  else lines.push({ id: "municipal", section: "calcul", label: `Additionnels communaux${profile.municipality ? ` (${profile.municipality})` : ""}`, amount: r2(sum(pr.map((p) => p.municipal))), status: "saisi", treatment: "Pourcentage de l'impôt", source: "Profil fiscal (taux de la commune)", rule: `${muni} % × impôt après réductions`, inputs: [{ label: "Taux communal", value: `${muni} %`, source: "Profil fiscal" }], params: [] });

  const ippTotal = sum(pr.map((p) => p.total));
  return { muni, ippTotal };
}

/** ── 9. Précomptes et versements (et majoration pour versements anticipés insuffisants) */
export function creditsStep(ctx: Ctx, pr: PersonResult[], ippTotal: number) {
  const { profile, P, lines, app } = ctx;
  const wht = sum(profile.persons.map((p, i) => (p.employee?.withholding ?? 0) * pr[i].factor)) + sum(profile.persons.map((p) => p.replacement?.withholding));
  const prepay = (profile.prepayments ?? 0) + sum(profile.persons.map((p) => p.selfEmployed?.prepayments));
  const divRefund = app.dividends?.recoverable ?? 0;
  const credits = wht + prepay + divRefund;
  profile.persons.forEach((p, i) => {
    if (!p.employee) return;
    lines.push({ id: `wht${i}`, section: "calcul", label: `Précompte professionnel retenu${pr.length > 1 ? ` — ${p.label}` : ""}`, amount: p.employee.withholding == null ? null : r2(-(p.employee.withholding * pr[i].factor)), status: p.employee.withholding == null ? "manquant" : pr[i].factor !== 1 || p.employee.estimated ? "estime" : "saisi", treatment: "Imputé sur l'impôt", source: p.employee.estimated ? "Votre salaire" : "Profil fiscal", rule: p.employee.estimated ? "Retenu chaque mois par l'employeur, 13e mois et pécule compris" : pr[i].factor !== 1 ? "Montant saisi projeté sur 12 mois" : "Montant saisi", inputs: [], params: [], person: i });
  });
  if (prepay > 0) lines.push({ id: "prepay", section: "calcul", label: "Versements anticipés", amount: r2(-prepay), status: "saisi", treatment: "Imputés sur l'impôt", source: "Profil fiscal", rule: "Montant saisi", inputs: [], params: [] });
  if (app.dividends) lines.push({ id: "divrefund", section: "placements", label: "Récupération du précompte sur dividendes (exonération)", amount: app.dividends.recoverable == null ? null : r2(-app.dividends.recoverable), status: app.dividends.recoverable == null ? "manquant" : "calcule", treatment: "Imputée via la déclaration", source: "Repris de Placements (dividendes)", rule: "min(dividendes d'actions, montant exonéré) × taux du précompte, plafonné au précompte retenu", inputs: [{ label: "Dividendes bruts", value: r2(app.dividends.gross), source: "Placements" }], params: ps(P.get("dividend.exemption"), P.get("dividend.wht_rate")), note: app.dividends.reason });
  // Majoration pour insuffisance de versements anticipés (indépendants)
  const seProfit = sum(profile.persons.map((p) => p.selfEmployed?.netProfit));
  if (seProfit > 0) {
    const inc = P.get("prepayment.increase_rate");
    const seNet = sum(lines.filter((l) => /^se\d/.test(l.id)).map((l) => l.amount));
    const totTaxable = sum(pr.map((p) => p.taxable));
    const share = totTaxable > 0 ? Math.min(Math.max(seNet / totTaxable, 0), 1) : 0;
    const due = Math.max(ippTotal * share - prepay, 0);
    const v = inc.v != null ? due * inc.v / 100 : null;
    lines.push({ id: "increase", section: "calcul", label: "Majoration pour versements anticipés insuffisants", amount: v == null ? null : r2(v), status: v == null ? "manquant" : "estime", treatment: "Supplément d'impôt", source: "Calcul", rule: "Approximation : impôt attribuable à l'activité indépendante non couvert × taux de majoration (sans les bonifications).", inputs: [], params: ps(inc) });
  }
  const increase = lines.find((l) => l.id === "increase")?.amount ?? 0;
  const result = ippTotal + (increase ?? 0) - credits;
  return { credits, prepay, increase, result };
}
