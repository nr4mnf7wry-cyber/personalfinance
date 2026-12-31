// Étapes « autres prélèvements » et synthèse du ménage : charge totale, revenus bruts, déjà payé,
// cash-flow mensuel et cascade.
import { r2 } from "@/lib/num";
import { ps, statusOf, sum, type Ctx } from "@/lib/tax/engine/core";
import type { LineStatus, PersonResult, TaxResult, UsedParam } from "@/lib/tax/engine/types";

/** ── Autres prélèvements : cotisations, précomptes mobilier et immobilier, taxes régionales, placements */
export function otherBurden(ctx: Ctx, pr: PersonResult[], v: { idx: { v: number | null; p: UsedParam | null }; muni: number | null; ippTotal: number; increase: number | null }) {
  const { profile, P, lines, warnings, app } = ctx;
  const { idx, muni, ippTotal, increase } = v;
  const burden: TaxResult["burden"] = [];
  const addB = (key: string, label: string, amount: number | null | undefined, status: LineStatus) => { if (amount != null && Math.abs(amount) >= 0.005) burden.push({ key, label, amount: r2(amount), status }); };
  addB("ipp", "Impôt sur les revenus (IPP)", ippTotal + (increase ?? 0), muni == null ? "estime" : "calcule");
  const sscTot = sum(pr.map((p) => p.ssc)) + sum(lines.filter((l) => l.id.startsWith("sscse")).map((l) => l.amount));
  addB("ssc", "Cotisations sociales", sscTot, "calcule");
  const csss = sum(profile.persons.map((p, i) => (p.employee?.csssWithheld ?? 0) * pr[i].factor));
  if (csss > 0) { addB("csss", "Cotisation spéciale sécu", csss, "saisi"); lines.push({ id: "csss", section: "autres", label: "Cotisation spéciale de sécurité sociale", amount: r2(csss), status: "saisi", treatment: "Retenue sur salaire ; régularisation finale non estimée", source: "Profil fiscal", rule: "Montant retenu (projeté si partiel). Le barème définitif sur le revenu du ménage n'est pas paramétré.", inputs: [], params: [] }); }
  const regMissing = app.regulatedInterestMissing ?? null;
  const movable = (app.dividends ? app.dividends.withheld - (app.dividends.recoverable ?? 0) : 0) + sum(app.regulatedInterest.map((x) => x.withheld)) + (regMissing?.withheld ?? 0) + (app.otherInterest?.withheld ?? 0);
  if (app.dividends) lines.push({ id: "divwht", section: "placements", label: "Précompte mobilier sur dividendes", amount: r2(app.dividends.withheld), status: "repris", treatment: "Impôt libératoire retenu à la source", source: "Repris de Placements (dividendes)", rule: "Somme des précomptes saisis (belges et étrangers convertis)", inputs: [{ label: "Dividendes bruts", value: r2(app.dividends.gross), source: "Placements" }], params: [] });
  app.regulatedInterest.forEach((h, k) => lines.push({ id: `regint${k}`, section: "placements", label: `Épargne réglementée — ${h.holder}`, amount: r2(h.withheld), status: "repris", treatment: `Exonéré jusqu'à ${r2(h.exempt)} € ; précompte au-delà`, source: "Repris de Fiscalité (intérêts)", rule: "Exonération par personne", inputs: [{ label: "Intérêts bruts", value: r2(h.gross), source: "Saisie intérêts" }], params: ps(P.get("savings.regulated_exemption"), P.get("savings.regulated_wht_rate")) }));
  if (regMissing) lines.push({ id: "regint_missing", section: "placements", label: "Épargne réglementée", amount: null, status: "manquant", treatment: "Exonération par personne non calculée : paramètre de l'année absent", source: "Repris de Fiscalité (intérêts)", rule: "Précompte retenu repris ; exonération et précompte attendu non estimés.", inputs: [{ label: "Intérêts bruts", value: r2(regMissing.gross), source: "Saisie intérêts" }, { label: "Précompte retenu", value: r2(regMissing.withheld), source: "Saisie intérêts" }], params: ps(P.get("savings.regulated_exemption"), P.get("savings.regulated_wht_rate")), note: regMissing.reason });
  if (app.otherInterest) lines.push({ id: "othint", section: "placements", label: "Autres intérêts (précompte)", amount: r2(app.otherInterest.withheld), status: "repris", treatment: "Précompte libératoire", source: "Repris de Fiscalité (intérêts)", rule: "Montant retenu", inputs: [{ label: "Bruts", value: r2(app.otherInterest.gross), source: "Saisie intérêts" }], params: [] });
  addB("movable", "Précompte mobilier", movable, "repris");
  // Précompte immobilier
  let ovTotal = 0; let ovEstimated = false;
  const ovRate = P.get("ov.base_rate", "VL"), modestMax = P.get("ov.modest_home.ki_max", "VL"), modestPct = P.get("ov.modest_home.pct", "VL");
  profile.properties.forEach((prop, k) => {
    const share = (prop.sharePct ?? 100) / 100;
    if (prop.propertyTaxReal != null) { ovTotal += prop.propertyTaxReal; lines.push({ id: `ov${k}`, section: "autres", label: `Précompte immobilier — ${prop.label || "bien"}`, amount: r2(prop.propertyTaxReal), status: "saisi", treatment: "Taxe régionale annuelle", source: "Profil fiscal (avertissement-extrait de rôle)", rule: "Montant réel saisi", inputs: [], params: [] }); return; }
    const reg = prop.region ?? profile.region;
    if (reg === "VL" && prop.cadastralIncome != null && idx.v != null && ovRate.v != null && prop.provincialOpc != null && prop.municipalOpc != null) {
      let v = prop.cadastralIncome * idx.v * ovRate.v / 100 * (1 + prop.provincialOpc / 100 + prop.municipalOpc / 100) * share;
      const modest = prop.use === "own_home" && modestMax.v != null && modestPct.v != null && prop.cadastralIncome <= modestMax.v;
      if (modest) v *= 1 - modestPct.v! / 100;
      ovTotal += v; ovEstimated = true;
      lines.push({ id: `ov${k}`, section: "autres", label: `Précompte immobilier — ${prop.label || "bien"}`, amount: r2(v), status: statusOf(ps(idx, ovRate, modestMax, modestPct), "estime"), treatment: "Taxe régionale annuelle (Flandre)", source: "Calcul", rule: "RC × indexation × taux flamand × (1 + additionnels provinciaux/100 + communaux/100) × quote-part" + (modest ? " − réduction habitation modeste" : "") + ". Réductions pour enfants et handicap non estimées.", inputs: [{ label: "Revenu cadastral", value: prop.cadastralIncome, source: "Profil fiscal" }, { label: "Additionnels prov. / comm.", value: `${prop.provincialOpc} / ${prop.municipalOpc}`, source: "Profil fiscal" }], params: ps(idx, ovRate, modestMax, modestPct) });
    } else {
      lines.push({ id: `ov${k}`, section: "autres", label: `Précompte immobilier — ${prop.label || "bien"}`, amount: null, status: "manquant", treatment: "Taxe régionale annuelle", source: "—", rule: reg !== "VL" ? "Calcul automatique disponible pour la Flandre uniquement : saisissez le montant de l'avertissement-extrait de rôle." : "Saisissez le montant réel ou le revenu cadastral et les additionnels.", inputs: [], params: [] });
      warnings.push({ text: `Précompte immobilier « ${prop.label || "bien"} » non renseigné.`, step: "immobilier" });
    }
  });
  addB("ov", "Précompte immobilier", ovTotal, ovEstimated ? "estime" : "saisi");
  // Véhicules
  const veh = sum(profile.vehicles.map((v) => sum([v.annualTax, v.registrationTax])));
  profile.vehicles.forEach((v, k) => lines.push({ id: `veh${k}`, section: "autres", label: `Taxes de circulation — ${v.label || "véhicule"}`, amount: v.annualTax == null && v.registrationTax == null ? null : r2(sum([v.annualTax, v.registrationTax])), status: v.annualTax == null && v.registrationTax == null ? "manquant" : "saisi", treatment: "Taxe régionale", source: "Profil fiscal", rule: "Montant de l'avis de paiement (calcul automatique non fiable : dépend de la norme Euro, du CO2 et de la puissance).", inputs: [{ label: "Taxe annuelle", value: v.annualTax, source: "Profil fiscal" }, { label: "Taxe de mise en circulation", value: v.registrationTax, source: "Profil fiscal" }], params: [] }));
  addB("vehicle", "Taxes de circulation", veh, "saisi");
  // Placements
  if (app.tob) lines.push({ id: "tob", section: "placements", label: "Taxe sur les opérations de bourse", amount: r2(app.tob.paid), status: "repris", treatment: "Prélevée par le courtier à chaque opération", source: "Repris de Placements (transactions)", rule: "Somme des TOB saisies sur les transactions de l'année", inputs: [], params: [] });
  addB("tob", "Taxe sur les opérations de bourse", app.tob?.paid, "repris");
  if (app.reynders) { lines.push({ id: "reynders", section: "placements", label: "Taxe Reynders (fonds obligataires)", amount: r2(app.reynders), status: "repris", treatment: "Précompte à la vente", source: "Repris de Placements", rule: "Somme des montants saisis", inputs: [], params: [] }); addB("reynders", "Taxe Reynders", app.reynders, "repris"); }
  if (app.cgt) {
    lines.push({ id: "cgt", section: "placements", label: "Taxe sur les plus-values", amount: app.cgt.estimatedTax == null ? null : r2(app.cgt.estimatedTax), status: app.cgt.estimatedTax == null ? "manquant" : app.cgt.incomplete?.length ? "a_verifier" : "estime", treatment: "Imposition distincte des plus-values réalisées", source: "Repris de Placements (calcul par lot)", rule: "(plus-values nettes − exonération) × taux", inputs: [{ label: "Plus-values nettes réalisées", value: r2(app.cgt.net), source: "Placements" }, { label: "Exonération", value: app.cgt.exemption, source: "Paramètre" }], params: ps(P.get("cgt.rate"), P.get("cgt.exemption")), note: [app.cgt.reason, ...(app.cgt.incomplete ?? [])].filter(Boolean).join(" ") || undefined });
    addB("cgt", "Taxe sur les plus-values", app.cgt.estimatedTax, "estime");
  }
  // Taxe sur comptes-titres
  const tr = P.get("tct.rate"), tt = P.get("tct.threshold"), tc = P.get("tct.cap_pct");
  // Compte à deux : un compte-titres par personne, le seuil s'applique à chacun
  const accounts = app.securitiesAccounts ?? (app.securitiesAccountValue != null ? [{ label: "", value: app.securitiesAccountValue }] : []); let tct = 0;
  accounts.forEach((acc, k) => {
    if (tt.v == null) return; const id = k ? `tct${k}` : "tct"; const label = `Taxe annuelle sur les comptes-titres${acc.label ? ` — ${acc.label}` : ""}`;
    if (acc.value >= tt.v && tr.v != null && tc.v != null) {
      const v = Math.min(acc.value * tr.v / 100, (acc.value - tt.v) * tc.v / 100); tct += v;
      lines.push({ id, section: "placements", label, amount: r2(v), status: "estime", treatment: "Valeur moyenne au-delà du seuil", source: "Calcul (valeur actuelle comme approximation de la moyenne)", rule: "min(valeur × taux, 10 % de l'excédent sur le seuil)", inputs: [{ label: "Valeur du portefeuille", value: r2(acc.value), source: "Placements" }], params: ps(tr, tt, tc) });
    } else lines.push({ id, section: "placements", label, amount: 0, status: "calcule", treatment: "Non due sous le seuil", source: "Calcul", rule: `Valeur du portefeuille sous le seuil de ${tt.v} € (appréciation par compte, approximation)`, inputs: [], params: ps(tt) });
  });
  if (tct > 0) addB("tct", "Taxe sur les comptes-titres", tct, "estime");
  // Autres taxes saisies
  profile.otherLevies.forEach((o, k) => lines.push({ id: `lev${k}`, section: "autres", label: o.label || "Taxe", amount: o.amount, status: o.amount == null ? "manquant" : "saisi", treatment: "Taxe locale ou régionale", source: "Profil fiscal", rule: "Montant saisi", inputs: [], params: [] }));
  addB("other", "Autres taxes saisies", sum(profile.otherLevies.map((o) => o.amount)), "saisi");
  // Taxes indirectes (optionnel)
  if (profile.indirect.enabled) {
    const vat = P.get("vat.standard");
    const spend = sum(profile.indirect.categories.map((c) => app.expensesByCategory[c]));
    const v = vat.v != null ? spend * vat.v / (100 + vat.v) : null;
    lines.push({ id: "vat", section: "autres", label: "Taxes indirectes (estimation indicative)", amount: v == null ? null : r2(v), status: "estime", treatment: "TVA comprise dans vos dépenses (taux normal appliqué à toutes les catégories choisies)", source: "Repris de Budget", rule: "Dépenses × TVA / (100 + TVA). Les taux réduits et accises ne sont pas distingués.", inputs: [{ label: "Dépenses retenues", value: r2(spend), source: "Budget" }], params: ps(vat) });
    addB("indirect", "Taxes indirectes (indicatif)", v, "estime");
  }
  burden.sort((a, b) => b.amount - a.amount);
  return { burden, sscTot, regMissing, veh };
}

/** Synthèse du ménage : totaux, déjà payé, cash-flow mensuel, cascade */
export function householdSummary(ctx: Ctx, pr: PersonResult[], v: {
  burden: TaxResult["burden"]; realEstateTotal: number; regMissing: { gross: number; withheld: number } | null; veh: number; maintDeduct: number[]; credits: number; result: number;
}) {
  const { profile, lines, app } = ctx;
  const { burden, realEstateTotal, regMissing, veh, maintDeduct, credits, result } = v;
  const totalBurden = sum(burden.map((b) => b.amount));
  const grossIncome = sum(pr.map((p) => p.gross)) + sum(profile.persons.map((p) => p.selfEmployed?.netProfit)) + sum(pr.map((p) => p.replacement + p.other)) + realEstateTotal
    + (app.dividends?.gross ?? 0) + sum(app.regulatedInterest.map((x) => x.gross)) + (regMissing?.gross ?? 0) + (app.otherInterest?.gross ?? 0) + sum(profile.persons.map((p) => sum([p.employee?.arrears, p.employee?.severance])));
  const indirect = burden.find((b) => b.key === "indirect")?.amount ?? 0;

  // Déjà payé : montants réellement retenus (non projetés)
  const alreadyPaid = sum(profile.persons.map((p) => sum([p.employee?.withholding, p.employee?.socialContrib, p.employee?.csssWithheld, p.replacement?.withholding, p.selfEmployed?.prepayments, p.selfEmployed?.socialContrib])))
    + (profile.prepayments ?? 0) + (app.dividends?.withheld ?? 0) + sum(app.regulatedInterest.map((x) => x.withheld)) + (regMissing?.withheld ?? 0) + (app.otherInterest?.withheld ?? 0) + (app.tob?.paid ?? 0) + (app.reynders ?? 0) + (app.cgt?.withheld ?? 0)
    + sum(profile.properties.map((p) => p.propertyTaxReal)) + veh + sum(profile.otherLevies.map((o) => o.amount));
  const stillDue = Math.max(totalBurden - indirect - alreadyPaid, 0);

  // Cash-flow mensuel (retenues salariales réparties sur les mois couverts, TOB au mois de l'opération)
  const monthly = Array.from({ length: 12 }, (_, m) => ({ month: m + 1, paid: 0, projected: 0 }));
  profile.persons.forEach((p) => {
    const e = p.employee; if (!e) return;
    const months = e.monthsCovered ?? 12; const perM = sum([e.withholding, e.socialContrib, e.csssWithheld]) / months;
    for (let m = 0; m < 12; m++) { if (m < months) monthly[m].paid += perM; else if (profile.annualize) monthly[m].projected += perM; }
  });
  app.tobByMonth.forEach((v, m) => { monthly[m].paid += v; });

  // Cascade (ménage)
  const G = sum(pr.map((p) => p.gross)) + sum(profile.persons.map((p) => p.selfEmployed?.netProfit)) + sum(pr.map((p) => p.replacement + p.other)) + realEstateTotal;
  const S = sum(pr.map((p) => p.ssc)) + sum(lines.filter((l) => l.id.startsWith("sscse")).map((l) => l.amount));
  const C = sum(pr.map((p) => p.profCosts)) + sum(profile.persons.map((p) => p.selfEmployed?.vapz)) + sum(maintDeduct);
  const waterfall: TaxResult["waterfall"] = [
    { label: "Revenus bruts", value: r2(G), kind: "start" },
    { label: "Cotisations sociales", value: r2(-S), kind: "minus" },
    { label: "Frais et déductions", value: r2(-C), kind: "minus" },
    { label: "Revenu imposable", value: r2(sum(pr.map((p) => p.taxable))), kind: "subtotal" },
    { label: "Impôt selon le barème", value: r2(sum(pr.map((p) => p.scaleTax))), kind: "start" },
    { label: "Quotité exemptée", value: r2(-sum(pr.map((p) => p.tfsReduction))), kind: "minus" },
    { label: "Réductions d'impôt", value: r2(-sum(pr.map((p) => p.reductions + p.workBonus))), kind: "minus" },
    { label: "Revenus distincts", value: r2(sum(pr.map((p) => p.separate))), kind: "plus" },
    { label: "Additionnels communaux", value: r2(sum(pr.map((p) => p.municipal))), kind: "plus" },
    { label: "Précomptes et versements", value: r2(-credits), kind: "minus" },
    { label: result >= 0 ? "Supplément" : "Remboursement", value: r2(result), kind: "end" },
  ];
  return { totalBurden, grossIncome, indirect, alreadyPaid, stillDue, monthly, waterfall };
}
