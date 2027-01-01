// Étapes « revenus » : revenus professionnels par personne, éléments exonérés, revenus immobiliers,
// rentes alimentaires payées.
import { r2 } from "@/lib/num";
import { annualFactor, ps, statusOf, sum, type Ctx, type Params } from "@/lib/tax/engine/core";
import type { LineStatus, Line, PersonResult } from "@/lib/tax/engine/types";
import type { Person } from "@/lib/tax/profile";

/** ── 1. Revenus professionnels, de remplacement et divers par personne */
export function personIncomes(ctx: Ctx): PersonResult[] {
  const { profile, P, lines, warnings } = ctx;
  const pr: PersonResult[] = profile.persons.map((person, i) => {
    const f = annualFactor(profile, person);
    const who = profile.persons.length > 1 ? ` — ${person.label}` : "";
    const e = person.employee;
    let gross: number | null = null, ssc: number | null = null, costs: number | null = null, method: "forfait" | "reels" | null = null;
    let netProf = 0;
    if (e) {
      if (e.grossTaxable == null) {
        lines.push({ id: `gross${i}`, section: "revenus", label: `Rémunérations brutes${who}`, amount: null, status: "manquant", treatment: "Imposable au barème", source: "Profil fiscal", rule: "Montant de la fiche 281.10 ou cumul des fiches de paie.", inputs: [], params: [], person: i });
      } else {
        gross = e.grossTaxable * f;
        lines.push({ id: `gross${i}`, section: "revenus", label: `Rémunérations brutes imposables${who}`, amount: r2(gross), status: f !== 1 || e.estimated ? "estime" : "saisi",
          treatment: "Imposable au barème progressif (après cotisations et frais professionnels)", source: e.estimated ? "Votre salaire" : "Profil fiscal (fiche 281.10 ou fiches de paie)",
          rule: e.estimated ? "12 mois, 13e mois et pécule ; les fiches de paie saisies remplacent le calcul" : f !== 1 ? `Montant saisi × 12 / ${e.monthsCovered} mois (projection annuelle)` : "Montant saisi",
          inputs: [{ label: "Montant saisi", value: e.grossTaxable, source: "Profil fiscal" }, ...(f !== 1 ? [{ label: "Mois couverts", value: e.monthsCovered ?? null, source: "Profil fiscal" }] : []),
            ...(e.benefitsIncluded != null ? [{ label: "dont avantages de toute nature", value: e.benefitsIncluded, source: "Profil fiscal" }] : [])],
          params: [], person: i });
        const sscRate = P.get("ssc.employee.rate");
        if (e.socialContrib != null) {
          ssc = e.socialContrib * f;
          lines.push({ id: `ssc${i}`, section: "revenus", label: `Cotisations sociales personnelles (ONSS)${who}`, amount: r2(ssc), status: f !== 1 || e.estimated ? "estime" : "saisi", treatment: "Déduites du brut imposable", source: e.estimated ? "Votre salaire" : "Profil fiscal", rule: f !== 1 ? "Montant saisi projeté sur 12 mois" : "Montant saisi", inputs: [{ label: "Montant saisi", value: e.socialContrib, source: "Profil fiscal" }], params: [], person: i });
        } else if (sscRate.v != null) {
          const base = Math.max(gross - (e.benefitsIncluded ?? 0) * f, 0);
          ssc = base * sscRate.v / 100;
          lines.push({ id: `ssc${i}`, section: "revenus", label: `Cotisations sociales personnelles (ONSS)${who}`, amount: r2(ssc), status: "estime", treatment: "Déduites du brut imposable", source: "Calcul (montant retenu non saisi)", rule: "(brut − avantages de toute nature) × taux ONSS. Le bonus à l'emploi social n'est pas déduit : saisissez le montant retenu pour plus de précision.", inputs: [{ label: "Base", value: r2(base), source: "Profil fiscal" }], params: ps(sscRate), person: i });
        } else {
          lines.push({ id: `ssc${i}`, section: "revenus", label: `Cotisations sociales personnelles (ONSS)${who}`, amount: null, status: "manquant", treatment: "Déduites du brut imposable", source: "—", rule: "Montant non saisi et taux absent.", inputs: [], params: ps(sscRate), person: i });
        }
        const afterSsc = gross - (ssc ?? 0);
        const fRate = P.get("ipp.profcosts.rate"), fMax = P.get("ipp.profcosts.max");
        const forfait = fRate.v != null && fMax.v != null ? Math.min(afterSsc * fRate.v / 100, fMax.v) : null;
        if (e.actualCosts != null && (forfait == null || e.actualCosts > forfait)) { costs = e.actualCosts; method = "reels"; }
        else if (forfait != null) { costs = forfait; method = "forfait"; }
        lines.push({ id: `costs${i}`, section: "revenus", label: `Frais professionnels${who}`, amount: costs == null ? null : r2(costs),
          status: costs == null ? "manquant" : method === "reels" ? "saisi" : statusOf(ps(fRate, fMax), "calcule"),
          treatment: method === "reels" ? "Frais réels (à prouver)" : "Forfait légal", source: method === "reels" ? "Profil fiscal" : "Calcul",
          rule: `Forfait = min(${fRate.v ?? "?"} % × (brut − cotisations), ${fMax.v ?? "?"} €)${e.actualCosts != null ? ` ; frais réels saisis : ${e.actualCosts} € → le montant le plus élevé est retenu` : ""}`,
          inputs: [{ label: "Brut − cotisations", value: r2(afterSsc), source: "Calcul" }, ...(forfait != null ? [{ label: "Forfait", value: r2(forfait), source: "Calcul" }] : [])],
          params: ps(fRate, fMax), person: i });
        netProf += afterSsc - (costs ?? 0);
      }
      // Revenus exonérés : contrôle des plafonds
      checkExempt(e, P, lines, i, who, f);
      if ((e.arrears ?? 0) + (e.severance ?? 0) > 0) {
        lines.push({ id: `sep${i}`, section: "revenus", label: `Arriérés et indemnités de départ${who}`, amount: r2((e.arrears ?? 0) + (e.severance ?? 0)), status: "saisi", treatment: "Imposés distinctement (taux moyen)", source: "Profil fiscal", rule: "Hors barème : imposés au taux moyen estimé de l'année.", inputs: [], params: [], person: i });
      }
    }
    // Indépendant
    const se = person.selfEmployed;
    if (se) {
      let sscSe = se.socialContrib;
      const r1 = P.get("ssc.selfemployed.rate1"), l1 = P.get("ssc.selfemployed.limit1"), r2p = P.get("ssc.selfemployed.rate2"), l2 = P.get("ssc.selfemployed.limit2");
      let sscStatus: LineStatus = "saisi";
      if (sscSe == null && se.netProfit != null && r1.v != null && l1.v != null && r2p.v != null && l2.v != null) {
        const base = Math.max(se.netProfit, 0); // approximation : base = bénéfice net
        sscSe = Math.min(base, l1.v) * r1.v / 100 + Math.max(Math.min(base, l2.v) - l1.v, 0) * r2p.v / 100;
        sscStatus = "estime";
      }
      if (se.netProfit == null) lines.push({ id: `se${i}`, section: "revenus", label: `Bénéfice net d'indépendant${who}`, amount: null, status: "manquant", treatment: "Imposable au barème", source: "Profil fiscal", rule: "", inputs: [], params: [], person: i });
      else {
        const np = se.netProfit - (sscSe ?? 0) - (se.vapz ?? 0);
        netProf += np;
        lines.push({ id: `se${i}`, section: "revenus", label: `Revenu net d'indépendant${who}`, amount: r2(np), status: "saisi", treatment: "Imposable au barème (cotisations sociales et PLCI déductibles)", source: "Profil fiscal (fiche 281.20 ou comptabilité)", rule: "Bénéfice net − cotisations sociales − PLCI", inputs: [{ label: "Bénéfice net", value: se.netProfit, source: "Profil fiscal" }, { label: "PLCI", value: se.vapz, source: "Profil fiscal" }], params: [], person: i });
        lines.push({ id: `sscse${i}`, section: "revenus", label: `Cotisations sociales d'indépendant${who}`, amount: sscSe == null ? null : r2(sscSe), status: sscSe == null ? "manquant" : sscStatus, treatment: "Déductibles", source: sscStatus === "estime" ? "Calcul (base = bénéfice net, approximation)" : "Profil fiscal", rule: "Tranches de cotisation paramétrées", inputs: [], params: sscStatus === "estime" ? ps(r1, l1, r2p, l2) : [], person: i });
      }
    }
    // Revenus de remplacement
    const rep = person.replacement;
    const replacement = rep ? sum([rep.unemployment, rep.sickness, rep.pension]) : 0;
    if (replacement > 0) {
      lines.push({ id: `rep${i}`, section: "revenus", label: `Revenus de remplacement${who}`, amount: r2(replacement), status: "saisi", treatment: "Imposables ; réduction d'impôt spécifique NON estimée", source: "Profil fiscal", rule: "Ajoutés au revenu imposable.", inputs: [], params: [], person: i, note: "La réduction pour revenus de remplacement dépend de paramètres non confirmés : l'impôt est surestimé." });
      warnings.push({ text: `Revenus de remplacement${who} : la réduction d'impôt correspondante n'est pas estimée (impôt surestimé).`, step: "revenus" });
    }
    const oi = person.otherIncome;
    const other = oi ? sum([oi.sideActivity]) : 0;
    if (other > 0) lines.push({ id: `side${i}`, section: "revenus", label: `Activités complémentaires${who}`, amount: r2(other), status: "estime", treatment: "Ajoutées au revenu imposable (régimes particuliers non modélisés)", source: "Profil fiscal", rule: "Approximation prudente : imposées au barème.", inputs: [], params: [], person: i });
    if ((oi?.copyright ?? 0) > 0) lines.push({ id: `copy${i}`, section: "revenus", label: `Droits d'auteur${who}`, amount: r2(oi!.copyright!), status: "saisi", treatment: "Précompte mobilier libératoire (hors barème)", source: "Profil fiscal", rule: "Non ajoutés au barème ; impôt retenu à la source.", inputs: [], params: [], person: i });
    if ((oi?.maintenanceReceived ?? 0) > 0) {
      const mr = P.get("maintenance.received.taxable_pct");
      warnings.push({ text: `Rentes alimentaires reçues${who} : part imposable ${mr.v == null ? "non paramétrée — non incluses" : "incluse"}.`, step: "revenus" });
    }
    return { label: person.label, factor: f, gross, ssc, profCosts: costs, profCostsMethod: method, netProfessional: netProf, realEstate: 0, replacement, other,
      quotientIn: 0, taxable: 0, scaleTax: 0, tfs: 0, tfsReduction: 0, basicTax: 0, reductions: 0, workBonus: 0, afterReductions: 0, separate: 0, municipal: null, total: 0, marginalBracketPct: null };
  });
  return pr;
}

/** ── 1b. Revenus immobiliers (répartis entre les personnes) */
export function realEstateIncome(ctx: Ctx, pr: PersonResult[]) {
  const { profile, P, lines, warnings } = ctx;
  const idx = P.get("realestate.ki_index"), reval = P.get("realestate.revaluation_pct"), rentCosts = P.get("realestate.rent_costs_pct");
  let realEstateTotal = 0;
  profile.properties.forEach((prop, k) => {
    const share = (prop.sharePct ?? 100) / 100;
    if (prop.use === "own_home") {
      lines.push({ id: `re${k}`, section: "revenus", label: `${prop.label || "Habitation propre"} (habitation propre)`, amount: 0, status: "calcule", treatment: "Exonérée à l'impôt des personnes physiques", source: "Profil fiscal", rule: "Le revenu cadastral de l'habitation propre n'est pas imposé.", inputs: [{ label: "Revenu cadastral", value: prop.cadastralIncome, source: "Profil fiscal" }], params: [] });
      return;
    }
    if (prop.cadastralIncome == null || idx.v == null || reval.v == null) {
      lines.push({ id: `re${k}`, section: "revenus", label: prop.label || "Bien immobilier", amount: null, status: "manquant", treatment: "Revenu immobilier imposable", source: "Profil fiscal", rule: prop.cadastralIncome == null ? "Revenu cadastral non saisi." : "Paramètre manquant.", inputs: [], params: ps(idx, reval) });
      warnings.push({ text: `Revenu immobilier « ${prop.label || "bien"} » non calculé.`, step: "immobilier" });
      return;
    }
    const kiIdx = prop.cadastralIncome * idx.v;
    let v = kiIdx * (1 + reval.v / 100) * share; let rule = "RC × indexation × (1 + majoration) × quote-part";
    let used = ps(idx, reval);
    if (prop.use === "rented_professional") {
      if (prop.rentReceived == null || rentCosts.v == null) { v = NaN; }
      else { v = Math.max(prop.rentReceived * (1 - rentCosts.v / 100), kiIdx * (1 + reval.v / 100)) * share; rule = "max(loyer − frais forfaitaires, RC revalorisé) × quote-part (plafond des frais non appliqué)"; used = ps(idx, reval, rentCosts); }
    }
    // intérêts d'emprunts liés à ce bien : déductibles des revenus immobiliers (limités à ceux-ci)
    const interest = profile.mortgages.filter((m) => m.propertyIndex === k).reduce((a, m) => a + (m.interestPaid ?? 0), 0);
    if (Number.isNaN(v)) {
      lines.push({ id: `re${k}`, section: "revenus", label: prop.label || "Bien loué", amount: null, status: "manquant", treatment: "Revenu immobilier imposable", source: "Profil fiscal", rule: "Loyer non saisi.", inputs: [], params: used });
      return;
    }
    const net = Math.max(v - interest, 0);
    realEstateTotal += net;
    lines.push({ id: `re${k}`, section: "revenus", label: prop.label || "Bien immobilier", amount: r2(net), status: statusOf(used, "calcule"), treatment: "Revenu immobilier imposable au barème", source: "Profil fiscal", rule: rule + (interest ? " − intérêts d'emprunt (plafonnés au revenu du bien)" : ""),
      inputs: [{ label: "Revenu cadastral", value: prop.cadastralIncome, source: "Profil fiscal" }, { label: "Quote-part", value: `${prop.sharePct ?? 100} %`, source: "Profil fiscal" }, ...(interest ? [{ label: "Intérêts déduits", value: r2(Math.min(interest, v)), source: "Profil fiscal / Dettes" }] : [])], params: used });
  });
  // répartition : imposition commune → moitié chacun ; sinon personne 1
  if (pr.length === 2) { pr[0].realEstate = realEstateTotal / 2; pr[1].realEstate = realEstateTotal / 2; } else pr[0].realEstate = realEstateTotal;
  return { idx, realEstateTotal };
}

/** Rentes alimentaires payées : part déductible par personne */
export function maintenancePaid(ctx: Ctx, pr: PersonResult[]): number[] {
  const { profile, P, lines } = ctx;
  const mp = P.get("maintenance.paid.deductible_pct");
  const maintDeduct = profile.persons.map((p) => (p.deductions.maintenancePaid ?? 0) > 0 && mp.v != null ? p.deductions.maintenancePaid! * mp.v / 100 : 0);
  profile.persons.forEach((p, i) => {
    if ((p.deductions.maintenancePaid ?? 0) > 0) lines.push({ id: `maint${i}`, section: "deductions", label: `Rentes alimentaires payées${pr.length > 1 ? ` — ${p.label}` : ""}`, amount: mp.v == null ? null : r2(maintDeduct[i]), status: statusOf(ps(mp), "calcule"), treatment: "Dépense déductible du revenu", source: "Profil fiscal", rule: "Montant payé × part déductible", inputs: [{ label: "Payé", value: p.deductions.maintenancePaid, source: "Profil fiscal" }], params: ps(mp), person: i });
  });
  return maintDeduct;
}

/** Éléments exonérés : vérifie les plafonds paramétrés (ils ne sont jamais imposés ici). */
function checkExempt(e: NonNullable<Person["employee"]>, P: Params, lines: Line[], i: number, who: string, f: number) {
  const items: { id: string; label: string; amount: number | null; key: string; limit: (v: number) => number | null; rule: string }[] = [
    { id: "meal", label: "Chèques-repas (part patronale)", amount: e.mealVoucherCount != null && e.mealVoucherEmployerPart != null ? e.mealVoucherCount * e.mealVoucherEmployerPart : null, key: "exempt.meal_voucher_employer", limit: (v) => e.mealVoucherEmployerPart != null && e.mealVoucherEmployerPart > v ? 1 : 0, rule: "Exonérés si l'intervention patronale par chèque ne dépasse pas le maximum." },
    { id: "telework", label: "Indemnité de bureau (télétravail)", amount: e.teleworkMonthly != null ? e.teleworkMonthly * 12 : null, key: "exempt.telework_month", limit: (v) => e.teleworkMonthly != null && e.teleworkMonthly > v ? 1 : 0, rule: "Exonérée jusqu'au maximum mensuel." },
    { id: "bike", label: "Indemnité vélo", amount: e.bikeAllowance, key: "exempt.bike_max", limit: (v) => e.bikeAllowance != null && e.bikeAllowance > v ? 1 : 0, rule: "Exonérée jusqu'au maximum annuel." },
    { id: "commute", label: "Intervention déplacements domicile-travail", amount: e.commuteAllowance, key: "exempt.commute_other", limit: (v) => e.commuteAllowance != null && e.commuteAllowance > v ? 1 : 0, rule: "Transports en commun : exonération totale ; autre moyen : jusqu'au maximum annuel." },
    { id: "cao90", label: "Bonus salarial (CCT 90)", amount: e.cao90Bonus, key: "exempt.cao90", limit: (v) => e.cao90Bonus != null && e.cao90Bonus > v ? 1 : 0, rule: "Exonéré d'impôt jusqu'au maximum ; cotisation de solidarité retenue." },
  ];
  for (const it of items) {
    if (it.amount == null || it.amount <= 0) continue;
    const p = P.get(it.key);
    const over = p.v != null ? it.limit(p.v) : null;
    lines.push({ id: `${it.id}${i}`, section: "revenus", label: `${it.label}${who}`, amount: Math.round(it.amount * 100) / 100, status: p.v == null ? "manquant" : over ? "a_verifier" : "saisi",
      treatment: over ? "Au-delà du plafond exonéré : la partie excédentaire est en principe imposable (vérifiez votre fiche)" : "Exonéré d'impôt", source: "Profil fiscal", rule: it.rule, inputs: [], params: p.p ? [p.p] : [], person: i });
  }
  void f;
}
