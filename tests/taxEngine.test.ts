// Profils de référence — revenus 2026, exercice d'imposition 2027, Flandre.
// Les montants attendus sont calculés À LA MAIN dans les commentaires (barème 16 720 / 29 510 / 51 070 €,
// 25/40/45/50 %, quotité 11 550 €, forfait 30 % max 6 070 €). Ils ne sont PAS comparés à Tax-Calc
// (protégé par une vérification anti-robot) : voir docs/fiscalite-validation.md.
import { describe, test, expect } from "vitest";
import { computeTax, emptyAppData, scale, diffResults, summarize } from "@/lib/tax/engine";
import { findOpportunities, rankOpportunities } from "@/lib/tax/opportunities";
import { emptyProfile, emptyPerson, completeness, isJoint, profileSchema, type TaxProfile } from "@/lib/tax/profile";
import { applyScenario } from "@/lib/tax/scenarios";
import { loadTaxParams } from "./helpers/taxParams";

const params = loadTaxParams();
const Y = 2026;
const app = emptyAppData();

function single(gross: number, ssc: number | null, wht: number | null, muni: number | null = 7): TaxProfile {
  const p = emptyProfile();
  p.region = "VL"; p.municipality = "Gand"; p.municipalRate = muni; p.marital = "single"; p.propertiesConfirmed = true;
  p.persons[0].birthYear = 1985;
  Object.assign(p.persons[0].employee!, { grossTaxable: gross, socialContrib: ssc, withholding: wht, monthsCovered: 12 });
  return p;
}
const close = (a: number, b: number, d = 0.02) => expect(Math.abs(a - b)).toBeLessThanOrEqual(d);

describe("barème", () => {
  test("tranches progressives", () => {
    const br = [16720, 29510, 51070], rt = [25, 40, 45, 50];
    close(scale(16720, br, rt)!, 4180);
    close(scale(37395, br, rt)!, 4180 + 5116 + 7885 * 0.45);
    close(scale(60000, br, rt)!, 4180 + 5116 + 21560 * 0.45 + 8930 * 0.5);
    expect(scale(1000, [16720, null, 51070], rt)).toBeNull();
  });
});

describe("profils de référence", () => {
  test("1. salarié isolé, 50 000 € bruts", () => {
    // 50 000 − 6 535 = 43 465 ; forfait min(13 039,50 ; 6 070) → 37 395 ; barème 12 844,25 ; quotité 2 887,50
    // → 9 956,75 ; additionnels 7 % → 10 653,72 ; précompte 11 000 → remboursement 346,28
    const r = computeTax(single(50000, 6535, 11000), params, Y, app);
    close(r.persons[0].taxable, 37395);
    close(r.persons[0].scaleTax, 12844.25);
    close(r.persons[0].tfsReduction, 2887.5);
    close(r.ipp.total, 10653.72);
    close(r.ipp.result, -346.28);
    expect(r.complete).toBe(true);
    expect(r.assessmentYear).toBe(2027);
  });

  test("2. bas salaire + bonus à l'emploi", () => {
    // 20 000 − 2 614 = 17 386 ; forfait 5 215,80 → 12 170,20 ; barème 3 042,55 ; − 2 887,50 = 155,05
    // bonus fiscal 33,14 % × 600 + 63 % × 400 = 450,84, limité à l'impôt → 0
    const p = single(20000, 2614, 0);
    close(computeTax(p, params, Y, app).ipp.total, 165.9);
    p.persons[0].employee!.workBonusA = 600; p.persons[0].employee!.workBonusB = 400;
    close(computeTax(p, params, Y, app).ipp.total, 0);
  });

  test("3. couple marié, un revenu, 2 enfants (quotient conjugal)", () => {
    // P1 : 60 000 − 7 842 − 6 070 = 46 088 ; quotient min(30 % × 46 088 = 13 826,40 ; 11 780) = 11 780
    // P1 34 308 → barème 11 455,10 ; quotité 11 550 + 5 130 = 16 680 → 4 170 ; impôt 7 285,10
    // P2 11 780 → 2 945 − 2 887,50 = 57,50 ; total × 1,07 = 7 856,58
    const p = single(60000, 7842, 9000);
    p.marital = "married"; p.statusChangedThisYear = false;
    const partner = emptyPerson("Partenaire"); partner.employee = null; p.persons.push(partner);
    p.dependants = [2015, 2018].map((y) => ({ kind: "child" as const, label: "Enfant", birthYear: y, disabled: false, coParenting: false, netResources: 0, childcareDays: null, childcarePaid: null }));
    const r = computeTax(p, params, Y, app);
    expect(r.joint).toBe(true);
    close(r.persons[0].quotientIn, -11780);
    close(r.persons[0].basicTax, 7285.1);
    close(r.persons[1].basicTax, 57.5);
    close(r.ipp.total, 7856.58);
  });

  test("4. épargne-pension 1 050 € (régime 30 %)", () => {
    const p = single(50000, 6535, 11000); p.persons[0].deductions.pensionSavings = 1050; p.persons[0].deductions.pensionRegime = "30";
    close(computeTax(p, params, Y, app).ipp.total, (9956.75 - 315) * 1.07);
  });

  test("5. enfant, garde et libéralités", () => {
    // quotité 11 550 + 2 130 = 13 680 → 3 420 ; 12 844,25 − 3 420 = 9 424,25 ; dons 500 × 30 % = 150 ;
    // garde min(1 000 ; 100 j × 17,30) × 45 % = 450 → 8 824,25 × 1,07 = 9 441,95
    const p = single(50000, 6535, 11000);
    p.dependants = [{ kind: "child", label: "Léa", birthYear: 2021, disabled: false, coParenting: false, netResources: 0, childcareDays: 100, childcarePaid: 1000 }];
    p.persons[0].deductions.donations = 500;
    close(computeTax(p, params, Y, app).ipp.total, 9441.95);
  });

  test("6. voiture de société (avantage compris dans le brut, ONSS estimée)", () => {
    // ONSS estimée 13,07 % × (50 000 − 3 000) = 6 142,90 → 43 857,10 − 6 070 = 37 787,10
    // barème 12 844,25 + 392,10 × 45 % = 13 020,70 ; − 2 887,50 = 10 133,20 × 1,07 = 10 842,52
    const p = single(50000, null, 11000); p.persons[0].employee!.benefitsIncluded = 3000;
    const r = computeTax(p, params, Y, app);
    expect(r.lines.find((l) => l.id === "ssc0")!.status).toBe("estime");
    close(r.ipp.total, 10842.52);
  });

  test("7. indépendant sans versements anticipés", () => {
    // 40 000 − 8 000 − 1 000 = 31 000 ; barème 9 966,50 − 2 887,50 = 7 079 × 1,07 = 7 574,53
    // majoration 6,75 % × 7 574,53 = 511,28
    const p = emptyProfile(); p.region = "VL"; p.municipalRate = 7; p.marital = "single";
    p.persons[0].employee = null; p.persons[0].selfEmployed = { netProfit: 40000, socialContrib: 8000, vapz: 1000, prepayments: 0 };
    const r = computeTax(p, params, Y, app);
    close(r.persons[0].afterReductions * 1.07, 7574.53);
    close(r.lines.find((l) => l.id === "increase")!.amount!, 511.28);
  });

  test("8. investisseur : dividendes récupérés via la déclaration", () => {
    const a = { ...emptyAppData(), dividends: { gross: 2000, withheld: 600, recoverable: 249.9 } };
    const r = computeTax(single(50000, 6535, 11000), params, Y, a);
    close(r.ipp.result, -346.28 - 249.9);
    close(r.burden.find((b) => b.key === "movable")!.amount, 350.1);
  });

  test("9. seconde résidence non louée", () => {
    // 1 000 × 2,3 × 1,4 = 3 220 → 40 615 ; barème 12 844,25 + 1 449 = 14 293,25 ; − 2 887,50 → × 1,07 = 12 204,15
    const p = single(50000, 6535, 11000);
    p.properties = [{ label: "Appartement côte", use: "second_home", region: "VL", cadastralIncome: 1000, sharePct: 100, rentReceived: null, provincialOpc: null, municipalOpc: null, propertyTaxReal: 900 }];
    const r = computeTax(p, params, Y, app);
    close(r.ipp.total, 12204.15);
    close(r.burden.find((b) => b.key === "ov")!.amount, 900);
  });

  test("10. projection : 6 mois saisis = année complète", () => {
    const p = single(25000, 3267.5, 5500); p.persons[0].employee!.monthsCovered = 6;
    const r = computeTax(p, params, Y, app);
    close(r.ipp.result, -346.28);
    expect(r.lines.find((l) => l.id === "gross0")!.status).toBe("estime");
    p.annualize = false;
    expect(computeTax(p, params, Y, app).persons[0].gross).toBe(25000);
  });

  test("11. actions de l'employeur : avantage reconnu compris dans le brut, pas d'impôt en double", () => {
    const a = { ...emptyAppData(), employerEquity: { recognized: 1500, estimated: 0, payrollWithheld: 600 } };
    close(computeTax(single(50000, 6535, 11000), params, Y, a).ipp.total, 10653.72);
  });

  test("12. précompte immobilier flamand estimé", () => {
    // 800 × 2,3 × 3,97 % × (1 + 3,5 + 13) = 1 278,34
    const p = single(50000, 6535, 11000);
    p.properties = [{ label: "Maison", use: "own_home", region: "VL", cadastralIncome: 800, sharePct: 100, rentReceived: null, provincialOpc: 350, municipalOpc: 1300, propertyTaxReal: null }];
    const r = computeTax(p, params, Y, app);
    close(r.lines.find((l) => l.id === "ov0")!.amount!, 1278.34);
    close(r.ipp.total, 10653.72); // habitation propre exonérée à l'IPP
  });
});

describe("règles et cas limites", () => {
  test("taux marginal ≈ 54,9 % (45 % + additionnels, plus ONSS)", () => {
    const r = computeTax(single(50000, 6535, 11000), params, Y, app);
    close(r.marginalRate!, 54.93, 0.05);
  });
  test("taux communal manquant : estimation incomplète, jamais 0 silencieux", () => {
    const r = computeTax(single(50000, 6535, 11000, null), params, Y, app);
    expect(r.complete).toBe(false);
    expect(r.ipp.municipalMissing).toBe(true);
    expect(r.warnings.some((w) => /communal/.test(w.text))).toBe(true);
    close(r.ipp.total, 9956.75);
  });
  test("paramètre du barème manquant : impôt non calculable signalé", () => {
    const r = computeTax(single(50000, 6535, 11000), params.filter((p) => p.key !== "ipp.rate4"), Y, app);
    expect(r.warnings.some((w) => /Barème/.test(w.text))).toBe(true);
    expect(r.complete).toBe(false);
  });
  test("année précédente comme estimation provisoire, seulement sur demande", () => {
    const ps = params.filter((p) => !(p.key === "ipp.tfs.base" && p.incomeYear === 2026));
    ps.push({ ...params.find((p) => p.key === "ipp.tfs.base")!, incomeYear: 2025, value: 10910 });
    const p = single(50000, 6535, 11000);
    const strict = computeTax(p, ps, Y, app);
    expect(strict.provisional).toBe(false);
    expect(strict.warnings.some((w) => /Quotité exemptée de base manquante/.test(w.text))).toBe(true);
    p.allowProvisional = true;
    const prov = computeTax(p, ps, Y, app);
    expect(prov.provisional).toBe(true);
    close(prov.persons[0].tfsReduction, 2727.5);
    expect(prov.lines.find((l) => l.id === "tfs0")!.status).toBe("provisoire");
  });
  test("revenu nul : impôt nul, précompte remboursé", () => {
    const r = computeTax(single(0, 0, 100), params, Y, app);
    close(r.ipp.total, 0); close(r.ipp.result, -100);
  });
  test("mariage dans l'année : imposition distincte", () => {
    const p = single(50000, 6535, 11000); p.marital = "married"; p.statusChangedThisYear = true; p.persons.push(emptyPerson("Partenaire"));
    expect(isJoint(p)).toBe(false);
    expect(computeTax(p, params, Y, app).lines.find((l) => l.id === "quotient")).toBeUndefined();
  });
  test("déménagement de région : le précompte immobilier hors Flandre n'est pas inventé", () => {
    const p = single(50000, 6535, 11000); p.region = "WAL";
    p.properties = [{ label: "Maison", use: "own_home", region: "WAL", cadastralIncome: 800, sharePct: 100, rentReceived: null, provincialOpc: 350, municipalOpc: 1300, propertyTaxReal: null }];
    const r = computeTax(p, params, Y, app);
    expect(r.lines.find((l) => l.id === "ov0")!.amount).toBeNull();
  });
  test("enfant au-delà du plafond de ressources : pas à charge", () => {
    const p = single(50000, 6535, 11000);
    p.dependants = [{ kind: "child", label: "Tom", birthYear: 2004, disabled: false, coParenting: false, netResources: 20000, childcareDays: null, childcarePaid: null }];
    close(computeTax(p, params, Y, app).ipp.total, 10653.72);
  });
  test("coparentage : moitié du supplément", () => {
    // 1 enfant en coparentage : 2 130 / 2 = 1 065 → quotité 12 615 → 3 153,75
    const p = single(50000, 6535, 11000);
    p.dependants = [{ kind: "child", label: "Tom", birthYear: 2016, disabled: false, coParenting: true, netResources: 0, childcareDays: null, childcarePaid: null }];
    close(computeTax(p, params, Y, app).persons[0].tfsReduction, 3153.75);
  });
  test("autres personnes à charge : paramètre non confirmé → avertissement, pas de valeur inventée", () => {
    const p = single(50000, 6535, 11000);
    p.dependants = [{ kind: "other", label: "Oncle", birthYear: 1950, disabled: false, coParenting: false, netResources: 1000, childcareDays: null, childcarePaid: null }];
    const r = computeTax(p, params, Y, app);
    expect(r.warnings.some((w) => /Autres personnes à charge/.test(w.text))).toBe(true);
    close(r.ipp.total, 10653.72);
  });
  test("chaque ligne chiffrée est traçable (règle + statut)", () => {
    const r = computeTax(single(50000, 6535, 11000), params, Y, app);
    for (const l of r.lines) { expect(l.rule.length).toBeGreaterThan(0); expect(l.status).toBeTruthy(); }
    expect(r.lines.find((l) => l.id === "scale0")!.params.map((x) => x.key)).toContain("ipp.rate4");
  });
});

describe("liens avec les autres modules (régression)", () => {
  test("un dividende reçu modifie la fiche et apparaît dans le journal des changements", () => {
    const p = single(50000, 6535, 11000);
    const before = computeTax(p, params, Y, app);
    const after = computeTax(p, params, Y, { ...emptyAppData(), dividends: { gross: 400, withheld: 120, recoverable: 120 } });
    const d = diffResults(summarize(before), after);
    expect(d.some((x) => /dividendes/i.test(x.label))).toBe(true);
  });
  test("un versement d'épargne-pension repris des Placements réduit l'impôt", () => {
    const p = single(50000, 6535, 11000);
    const r = computeTax(p, params, Y, { ...emptyAppData(), pensionSavingsFromInvestments: 1000 });
    close(r.ipp.total, (9956.75 - 300) * 1.07);
    expect(r.lines.find((l) => l.id === "pension0")!.source).toMatch(/Placements/);
  });
  test("une vente avec plus-value (Placements) entre dans la charge totale", () => {
    const a = { ...emptyAppData(), cgt: { estimatedTax: 500, withheld: 0, net: 15000, exemption: 10000, unusedExemption: 0, ratePct: 10 } };
    expect(computeTax(single(50000, 6535, 11000), params, Y, a).burden.find((b) => b.key === "cgt")!.amount).toBe(500);
  });
});

describe("profil, opportunités, scénarios", () => {
  test("profil vide valide et complétude", () => {
    expect(profileSchema.safeParse(emptyProfile()).success).toBe(true);
    const c = completeness(emptyProfile());
    expect(c.pct).toBeLessThan(50);
    expect(c.missing.some((m) => m.key === "municipalRate")).toBe(true);
  });
  test("opportunité épargne-pension chiffrée par le moteur", () => {
    const p = single(50000, 6535, 11000);
    const base = computeTax(p, params, Y, app);
    const o = findOpportunities(p, params, Y, app, base, new Date(2026, 11, 20)).find((x) => x.key === "pension0")!;
    close(o.saving!, 315 * 1.07, 0.6);
    expect(o.deadline).toBe("31/12/2026");
    const ranked = rankOpportunities(findOpportunities(p, params, Y, app, base, new Date(2026, 11, 20)));
    expect(ranked[0].saving).toBeGreaterThan(0);
  });
  test("scénario : les données réelles ne changent pas", () => {
    const p = single(50000, 6535, 11000);
    const snap = JSON.stringify(p);
    const s = applyScenario(p, app, { kind: "raise", amount: 5000, partnerGross: null, municipalRate: null, carBenefit: null, cadastralIncome: null }, Y);
    expect(JSON.stringify(p)).toBe(snap);
    expect(computeTax(s.profile, params, Y, app).ipp.total).toBeGreaterThan(computeTax(p, params, Y, app).ipp.total);
  });
  test("scénario naissance : supplément pour enfant de moins de 3 ans", () => {
    const p = single(50000, 6535, 11000);
    const s = applyScenario(p, app, { kind: "child", amount: null, partnerGross: null, municipalRate: null, carBenefit: null, cadastralIncome: null }, Y);
    // quotité 11 550 + 2 130 + 740 = 14 420 → 3 605 → (12 844,25 − 3 605) × 1,07
    close(computeTax(s.profile, params, Y, app).ipp.total, (12844.25 - 3605) * 1.07);
  });
});
