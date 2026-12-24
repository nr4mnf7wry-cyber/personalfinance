// Étape 6 de l'impôt des personnes physiques : réductions d'impôt (fédérales et régionales),
// bonus logement régional et bonus à l'emploi fiscal.
import { r2 } from "@/lib/num";
import { ageOf, ps, statusOf, sum, type Ctx } from "@/lib/tax/engine/core";
import type { LineStatus, PersonResult, TraceInput, UsedParam } from "@/lib/tax/engine/types";

/** Ajoute une ligne de réduction d'impôt et renvoie le montant retenu (0 si non calculable). */
function makeRed(ctx: Ctx, pr: PersonResult[]) {
  const { lines } = ctx;
  const red = (i: number, id: string, label: string, amount: number | null, used: UsedParam[], rule: string, inputs: TraceInput[], src: string, status?: LineStatus) => {
    lines.push({ id, section: "deductions", label: label + (pr.length > 1 ? ` — ${pr[i].label}` : ""), amount: amount == null ? null : r2(-amount), status: status ?? (amount == null ? "manquant" : statusOf(used, "calcule")), treatment: "Réduction d'impôt", source: src, rule, inputs, params: used, person: i });
    return amount ?? 0;
  };
  return red;
}

/** ── 6. Réductions d'impôt par personne */
export function reductions(ctx: Ctx, pr: PersonResult[], supHolder: number) {
  const { profile, P, warnings, app, region, incomeYear } = ctx;
  const red = makeRed(ctx, pr);
  profile.persons.forEach((person, i) => {
    const p = pr[i]; const d = person.deductions; let total = 0;
    // Épargne-pension
    const fromInv = i === 0 ? app.pensionSavingsFromInvestments : null;
    const pension = d.pensionSavings ?? fromInv;
    if (pension != null && pension > 0) {
      const regime = d.pensionRegime ?? "30";
      const c = P.get(`pension.ceiling_${regime}`), rr = P.get(`pension.rate_${regime}`);
      const v = c.v != null && rr.v != null ? Math.min(pension, c.v) * rr.v / 100 : null;
      total += red(i, `pension${i}`, `Épargne-pension (régime ${regime} %)`, v, ps(c, rr), `min(versements, plafond) × taux`, [{ label: "Versements de l'année", value: r2(pension), source: d.pensionSavings != null ? "Profil fiscal" : "Repris de Placements" }], d.pensionSavings != null ? "Profil fiscal" : "Placements (épargne-pension)");
    }
    // Épargne à long terme + assurance groupe (cotisations personnelles)
    const lts = sum([d.longTermSavings, d.groupInsuranceOwn]);
    if (lts > 0) {
      const lr = P.get("lts.rate"), lm = P.get("lts.max");
      const v = lr.v != null && lm.v != null ? Math.min(lts, lm.v) * lr.v / 100 : null;
      total += red(i, `lts${i}`, "Épargne à long terme et cotisations personnelles d'assurance groupe", v, ps(lr, lm), "min(primes, plafond de la corbeille) × taux. Le plafond lié au revenu n'est pas appliqué.", [{ label: "Primes", value: lts, source: "Profil fiscal" }], "Profil fiscal");
    }
    // Garde d'enfants (au contribuable qui reçoit les suppléments)
    if (i === supHolder) {
      const cr = P.get("childcare.rate"), cm = P.get("childcare.max_per_day"), ca = P.get("childcare.max_age");
      const kidsCare = profile.dependants.filter((k) => k.kind === "child" && (k.childcarePaid ?? 0) > 0);
      if (kidsCare.length) {
        let eligible = 0; const inputs: TraceInput[] = [];
        for (const k of kidsCare) {
          const age = ageOf(k, incomeYear);
          if (ca.v != null && age != null && age >= ca.v) continue;
          const cap = k.childcareDays != null && cm.v != null ? k.childcareDays * cm.v : null;
          eligible += cap == null ? k.childcarePaid! : Math.min(k.childcarePaid!, cap);
          inputs.push({ label: `${k.label || "Enfant"} : payé / jours`, value: `${k.childcarePaid} € / ${k.childcareDays ?? "?"} j`, source: "Profil fiscal" });
          if (k.childcareDays == null) warnings.push({ text: `Garde d'enfants (${k.label || "enfant"}) : nombre de jours manquant, plafond journalier non appliqué.`, step: "deductions" });
        }
        const v = cr.v != null ? eligible * cr.v / 100 : null;
        total += red(i, `childcare`, "Frais de garde d'enfants", v, ps(cr, cm, ca), "Σ min(montant payé, jours × plafond journalier) × taux", inputs, "Profil fiscal");
      }
    }
    // Libéralités
    if ((d.donations ?? 0) > 0) {
      const gr = P.get("gifts.rate"), gmin = P.get("gifts.min"), gabs = P.get("gifts.max_abs"), gpct = P.get("gifts.max_pct_income");
      let v: number | null = null;
      if (gr.v != null && gmin.v != null) {
        const caps = [d.donations!, gabs.v ?? Infinity, gpct.v != null ? p.taxable * gpct.v / 100 : Infinity];
        v = d.donations! >= gmin.v ? Math.min(...caps) * gr.v / 100 : 0;
      }
      total += red(i, `gifts${i}`, "Libéralités", v, ps(gr, gmin, gabs, gpct), "min(dons, 10 % du revenu, maximum absolu) × taux (minimum par institution)", [{ label: "Dons", value: d.donations, source: "Profil fiscal" }], "Profil fiscal");
    }
    // Titres-services (régional)
    if ((d.serviceVouchers ?? 0) > 0) {
      const sv = region ? P.get(`${region.toLowerCase()}.servicevouchers.rate`, region) : { v: null, p: null };
      const v = sv.v != null ? d.serviceVouchers! * sv.v / 100 : null;
      total += red(i, `sv${i}`, "Titres-services", v, ps(sv), "Montant × taux régional", [{ label: "Achats", value: d.serviceVouchers, source: "Profil fiscal" }], "Profil fiscal");
      if (v == null) warnings.push({ text: `Titres-services : réduction régionale non paramétrée pour ${incomeYear}, non estimée.`, step: "deductions" });
    }
    // Actions de l'employeur avec avantage fiscal (montant saisi)
    if ((d.employerSharesReduction ?? 0) > 0) total += red(i, `empred${i}`, "Réduction pour acquisition d'actions de l'employeur", d.employerSharesReduction, [], "Montant saisi (vérifiez sur votre fiche)", [], "Profil fiscal", "saisi");
    p.reductions = Math.min(total, p.basicTax);
    if (total > p.basicTax + 0.5) warnings.push({ text: `${pr.length > 1 ? p.label + " : " : ""}réductions supérieures à l'impôt ; l'excédent est perdu (sauf crédits remboursables).` });
  });
}

/** Bonus logement régional (saisi ou régime du prêt en Flandre) */
export function homeBonus(ctx: Ctx, pr: PersonResult[]) {
  const { profile, P, lines, warnings, incomeYear } = ctx;
  profile.mortgages.forEach((m, k) => {
    const prop = m.propertyIndex != null ? profile.properties[m.propertyIndex] : null;
    if (prop?.use !== "own_home") return;
    if (m.regionalBenefitClaimed != null) {
      pr[0].reductions = Math.min(pr[0].reductions + m.regionalBenefitClaimed, pr[0].basicTax);
      lines.push({ id: `wb${k}`, section: "deductions", label: `Avantage fiscal habitation propre — ${m.label || "prêt"}`, amount: r2(-m.regionalBenefitClaimed), status: "saisi", treatment: "Réduction régionale", source: "Profil fiscal (déclaration précédente)", rule: "Montant saisi.", inputs: [], params: [] });
    } else if (m.contractYear != null && profile.region === "VL") {
      // date de fin du bonus logement flamand : paramètre (vlaanderen.be), jamais codée en dur
      const end = P.get("vl.woonbonus.end_year", "VL");
      const yr: TraceInput = { label: "Année du contrat", value: m.contractYear, source: "Profil fiscal" };
      if (end.v == null) {
        lines.push({ id: `wb${k}`, section: "deductions", label: `Bonus logement flamand — ${m.label || "prêt"}`, amount: null, status: "manquant", treatment: "Réduction régionale", source: "—", rule: "Fin du bonus logement flamand non paramétrée pour cette année : régime du prêt non déterminé.", inputs: [yr], params: ps(end) });
        warnings.push({ text: `Prêt « ${m.label || "hypothécaire"} » : régime du bonus logement flamand non paramétré pour ${incomeYear}, non estimé.`, step: "immobilier" });
      } else if (m.contractYear < end.v) {
        const wb = P.get("vl.woonbonus.amount", "VL");
        lines.push({ id: `wb${k}`, section: "deductions", label: `Bonus logement flamand — ${m.label || "prêt"}`, amount: null, status: "manquant", treatment: `Réduction régionale (prêt conclu avant ${end.v})`, source: "—", rule: "Régime du prêt applicable, montant non paramétré : saisissez l'avantage de votre dernière déclaration.", inputs: [yr], params: ps(wb, end) });
        warnings.push({ text: `Prêt « ${m.label || "hypothécaire"} » antérieur à ${end.v} : un bonus logement flamand peut s'appliquer, non estimé.`, step: "immobilier" });
      } else {
        lines.push({ id: `wb${k}`, section: "deductions", label: `Prêt habitation propre — ${m.label || "prêt"}`, amount: 0, status: statusOf(ps(end), "calcule"), treatment: "Pas d'avantage régional", source: "Profil fiscal", rule: `En Flandre, le bonus logement n'existe plus pour les prêts conclus à partir du 01/01/${end.v}.`, inputs: [yr], params: ps(end) });
      }
    }
  });
}

/** Bonus à l'emploi fiscal */
export function workBonus(ctx: Ctx, pr: PersonResult[]) {
  const { profile, P } = ctx;
  const red = makeRed(ctx, pr);
  profile.persons.forEach((person, i) => {
    const e = person.employee; if (!e || ((e.workBonusA ?? 0) + (e.workBonusB ?? 0)) <= 0) return;
    const ra = P.get("workbonus.fiscal.rate_a"), rb = P.get("workbonus.fiscal.rate_b"), mx = P.get("workbonus.fiscal.max");
    const f = pr[i].factor;
    const v = ra.v != null && rb.v != null && mx.v != null ? Math.min(((e.workBonusA ?? 0) * ra.v + (e.workBonusB ?? 0) * rb.v) / 100 * f, mx.v) : null;
    pr[i].workBonus = Math.min(v ?? 0, Math.max(pr[i].basicTax - pr[i].reductions, 0));
    red(i, `wbonus${i}`, "Bonus à l'emploi fiscal", v, ps(ra, rb, mx), "(volet A × taux A + volet B × taux B), plafonné", [{ label: "Bonus social volet A", value: e.workBonusA, source: "Profil fiscal" }, { label: "Volet B", value: e.workBonusB, source: "Profil fiscal" }], "Profil fiscal");
  });
}
