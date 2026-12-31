// Impôts à deux : ensemble (une déclaration commune, même moteur) ou séparément (deux déclarations additionnées).
// Montants attendus : calculés à la main dans tests/taxEngine.test.ts (mêmes profils de référence) ou ici, en commentaire.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildAppData, loanOf, type SnapshotLike } from "@/lib/tax/appData";
import { completeTax, coupleTax, jointProfile, joinApp, joinInterest, legalMode, ownProfile, type TaxShare } from "@/lib/tax/couple";
import { computeTax, emptyAppData } from "@/lib/tax/engine";
import { emptyProfile, type Dependant, type Property, type TaxProfile } from "@/lib/tax/profile";
import { loadTaxParams } from "@/tests/helpers/taxParams";

const params = loadTaxParams(); const Y = 2026;
function person(gross: number | null, ssc: number | null, wht: number | null, x: Partial<TaxProfile> = {}): TaxProfile {
  const p = emptyProfile(); Object.assign(p, { region: "VL", municipality: "Gand", municipalRate: 7, marital: "legal_cohab", statusChangedThisYear: false, propertiesConfirmed: true, ...x }); p.persons[0].birthYear = 1985;
  if (gross == null) p.persons[0].employee = null; else Object.assign(p.persons[0].employee!, { grossTaxable: gross, socialContrib: ssc, withholding: wht, monthsCovered: 12 }); return p;
}
const child = (label: string, birthYear: number | null, x: Partial<Dependant> = {}): Dependant => ({ kind: "child", label, birthYear, disabled: false, coParenting: false, netResources: null, childcareDays: null, childcarePaid: null, ...x });
const home = (x: Partial<Property> = {}): Property => ({ label: "Maison", use: "own_home", region: "VL", cadastralIncome: 1200, sharePct: 50, rentReceived: null, provincialOpc: null, municipalOpc: null, propertyTaxReal: null, ...x });
const share = (id: string, name: string, profile: TaxProfile | null, x: Partial<TaxShare> = {}): TaxShare => ({ id, name, profile, salary: null, partnerSalary: null, interest: [], ...x });
const snap = (x: Partial<SnapshotLike> = {}): SnapshotLike => ({ transactions: [], instruments: [], dividends: [], histories: {}, rates: { EUR: 1 } as any, debts: [], entries: [], employer: { instrumentIds: new Set() }, listedMarketValue: null, listedInvestedCapital: null, ...x });
const run = (a: TaxShare, b: TaxShare, sa = snap(), sb = snap()) => coupleTax([a, b], [sa, sb], params, Y);
const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(0.02);

describe("ce que prévoit la loi", () => {
  const p = (marital: TaxProfile["marital"], changed: boolean | null = null) => person(1, 0, 0, { marital, statusChangedThisYear: changed });
  it("mariés ou cohabitants légaux : déclaration commune, sauf l'année du changement ; cohabitants de fait et isolés : deux déclarations", () => {
    expect([legalMode(p("married", false), p("married", false)), legalMode(p("legal_cohab", true), p("legal_cohab", true)), legalMode(p("de_facto"), p("single")), legalMode(p("legal_cohab", false), null)].map((x) => x.mode)).toEqual(["joint", "separate", "separate", "joint"]);
  });
  it("rien n'est supposé : réponse absente ou différente → inconnu, et signalé", () => {
    expect(legalMode(null, p(null)).note?.label).toBe("État civil"); expect(legalMode(p("married", false), p("single")).mode).toBeNull(); expect(legalMode(p("married"), p("married")).note?.key).toBe("statusChanged"); expect(legalMode(p("married", false), p("married", true)).mode).toBeNull();
  });
});

describe("ensemble et séparément", () => {
  it("deux salaires proches : même impôt des deux façons (chacun son barème)", () => {
    // 50 000 € bruts, 6 535 € de cotisations → 10 653,72 € (tests/taxEngine, profil 1) ; précompte 11 000 → −346,28 chacun
    const c = run(share("a", "Camille", person(50000, 6535, 11000)), share("b", "Sacha", person(50000, 6535, 11000)));
    close(c.joint.result.ipp.result, -692.56); close(c.separate.ipp.result, -692.56); expect(c.own.map((o) => o.result.ipp.result)).toEqual([-346.28, -346.28]); expect(c.legal).toBe("joint"); expect(c.joint.result.joint).toBe(true); expect(c.separate.joint).toBe(false);
  });
  it("un seul revenu : la déclaration commune apporte le quotient conjugal, au montant du profil de référence", () => {
    // Profil 3 de tests/taxEngine : 60 000 € et deux enfants → 7 856,58 € ensemble. Seul : 46 088 → barème 16 756,10 (4 180 + 5 116 + 16 578 × 45 %), quotité 16 680 → 4 170 ; 12 586,10 × 1,07 = 13 467,13 €
    const c = run(share("a", "Camille", person(60000, 7842, 14000, { dependants: [child("Emma", 2018), child("Louis", 2020)] })), share("b", "Sacha", person(null, null, null)));
    close(c.joint.result.ipp.total, 7856.58); close(c.separate.ipp.total, 13467.13); expect(c.joint.result.ipp.total).toBeLessThan(c.separate.ipp.total); expect(completeTax(c)).toMatchObject({ result: c.joint.result.ipp.result });
  });
  it("le total des deux déclarations est la somme exacte des deux, ligne par ligne nommée", () => {
    const c = run(share("a", "Camille", person(50000, 6535, 11000)), share("b", "Sacha", person(32000, 4182, 5200))); const [x, y] = c.own.map((o) => o.result);
    close(c.separate.ipp.total, x.ipp.total + y.ipp.total); close(c.separate.ipp.credits, 16200); c.separate.waterfall.forEach((s, i) => close(s.value, x.waterfall[i].value + y.waterfall[i].value));
    expect(new Set(c.separate.lines.map((l) => l.id)).size).toBe(c.separate.lines.length); expect(c.separate.lines.every((l) => / — (Camille|Sacha)$/.test(l.label))).toBe(true);
  });
  it("la fiche d'une personne est celle du moteur pour elle seule, son partenaire décrit n'y entre pas", () => {
    const a = person(50000, 6535, 11000); const alone = person(50000, 6535, 11000, { marital: "single" }); a.persons.push({ ...person(20000, 2614, 0).persons[0], label: "Partenaire" });
    expect(computeTax(ownProfile(a, "Camille"), params, Y, emptyAppData()).ipp).toEqual(computeTax(alone, params, Y, emptyAppData()).ipp);
  });
  it("quotient conjugal écarté quand il augmenterait l'impôt (le plus petit revenu professionnel a déjà une pension élevée)", () => {
    const b = person(null, null, null); b.persons[0].replacement = { unemployment: null, sickness: null, pension: 60000, withholding: 12000 };
    const c = run(share("a", "Camille", person(50000, 6535, 11000)), share("b", "Sacha", b)); expect(c.joint.result.lines.find((l) => l.id === "quotient")).toMatchObject({ amount: 0, treatment: "Non appliqué" }); close(c.joint.result.ipp.total, c.separate.ipp.total);
  });
  it("l'autre personne n'a rien rempli : décrite par son partenaire, sinon incomplète — jamais 0 € présenté comme un résultat", () => {
    const a = person(50000, 6535, 11000); a.persons.push({ ...person(32000, 4182, 5200).persons[0], label: "Partenaire" });
    close(run(share("a", "Camille", a), share("b", "Sacha", null)).own[1].result.ipp.credits, 5200);
    const c = run(share("a", "Camille", person(50000, 6535, 11000)), share("b", "Sacha", null)); expect(c.joint.result.complete).toBe(false); expect(completeTax(c).complete).toBe(false);
    expect(c.missing.joint.find((m) => m.key === "gross1")).toMatchObject({ owner: "b", label: "Rémunération brute imposable (Sacha)" });
  });
  it("fiches de paie : complètent les champs vides de chacun, jamais ceux qui sont saisis", () => {
    const pay = { monthsCovered: 12, grossTaxable: 50000, socialContrib: 6535, withholding: 11000, pendingWithholding: false }; const vide = person(50000, null, null); Object.assign(vide.persons[0].employee!, { grossTaxable: null });
    const c = run(share("a", "Camille", vide, { salary: pay }), share("b", "Sacha", person(32000, 4182, 5200), { salary: pay })); close(c.own[0].result.ipp.result, -346.28); close(c.own[1].result.ipp.credits, 5200);
  });
});

describe("ce que les deux déclarent n'est compté qu'une fois", () => {
  const two = (a: Partial<TaxProfile>, b: Partial<TaxProfile>) => jointProfile(person(1, 0, 0, a), person(1, 0, 0, b), ["Camille", "Sacha"]);
  it("enfant : même prénom, ou même année sans prénom ; frais de garde des deux attestations additionnés", () => {
    const r = two({ dependants: [child("Emma", 2020, { childcarePaid: 600, childcareDays: 60 }), child("Louis", 2022)] }, { dependants: [child("emma", 2020, { childcarePaid: 400, childcareDays: 40 }), child("Nina", 2022), child("", 2022)] });
    expect(r.profile.dependants.map((d) => d.label)).toEqual(["Emma", "Louis", "Nina"]); expect(r.profile.dependants[0]).toMatchObject({ childcarePaid: 1000, childcareDays: 100 });
  });
  it("maison à moitié chacun : une maison entière ; prêt commun relié au bon bien", () => {
    const loan = { debtId: "d", contractYear: 2020, interestPaid: null, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null };
    const r = two({ properties: [home()], mortgages: [{ ...loan, label: "Prêt maison", propertyIndex: 0 }] }, { properties: [home({ label: "Studio", use: "rented_private", cadastralIncome: 700, sharePct: 100 }), home({ label: "Habitation" })], mortgages: [{ ...loan, debtId: "x", label: "Prêt studio", propertyIndex: 0 }, { ...loan, label: "Crédit", propertyIndex: 1 }] });
    expect(r.profile.properties.map((p) => [p.label, p.sharePct])).toEqual([["Maison", 100], ["Studio", 100]]); expect(r.profile.mortgages.map((m) => [m.label, m.propertyIndex])).toEqual([["Prêt maison", 0], ["Prêt studio", 1]]);
  });
  it("réponses différentes : signalées ; réponse d'une seule personne : reprise", () => { const r = two({ municipalRate: 7, municipality: null }, { municipalRate: 8, municipality: "Gand" }); expect(r.notes.map((n) => n.key)).toEqual(["municipalRate"]); expect(r.profile.municipality).toBe("Gand"); });
  it("même enfant dans deux déclarations séparées : signalé", () => { const d = { dependants: [child("Emma", 2020)], marital: "de_facto" as const }; expect(run(share("a", "Camille", person(50000, 6535, 11000, d)), share("b", "Sacha", person(32000, 4182, 5200, d))).notes.map((n) => n.label)).toEqual(["Emma : à charge dans vos deux déclarations"]); });
  it("prêt commun vu pour moitié par chacun : intérêts entiers ensemble", () => { const l = (interest: number) => ({ ...emptyAppData(), loans: [{ debtId: "d", label: "Prêt", type: "house", startYear: 2020, interest, capital: interest * 2 }] }); expect(joinApp(l(1500), l(1500), ["C", "S"]).loans).toMatchObject([{ interest: 3000, capital: 6000 }]); });
});

describe("exonérations personnelles", () => {
  it("dividendes, plus-values et taxe sur les comptes-titres : calculés par personne puis additionnés", () => {
    const a = { ...emptyAppData(), securitiesAccountValue: 700_000, dividends: { gross: 1000, withheld: 300, recoverable: 249 }, pensionSavingsFromInvestments: 1000 }, b = { ...emptyAppData(), securitiesAccountValue: 600_000, dividends: { gross: 500, withheld: 150, recoverable: 150 }, pensionSavingsFromInvestments: 500 };
    const all = joinApp(a, b, ["Camille", "Sacha"]); expect(all.dividends).toMatchObject({ gross: 1500, recoverable: 399 }); const c = jointProfile(person(50000, 6535, 11000), person(50000, 6535, 11000), ["Camille", "Sacha"]).profile; const r = computeTax(c, params, Y, all);
    // Chacun sous le seuil de 1 000 000 € : aucune taxe, bien que la somme le dépasse
    expect(r.lines.filter((l) => l.id.startsWith("tct")).map((l) => l.amount)).toEqual([0, 0]); expect(r.lines.filter((l) => /^pension\d/.test(l.id)).map((l) => l.amount)).toEqual([-300, -150]);
  });
  it("intérêts : chacun sous son prénom ; ceux notés pour l'autre seulement si l'autre n'en a pas", () => {
    const i = (holder: string, grossInterest: number) => ({ incomeYear: Y, isRegulated: true, holder, grossInterest, withholdingTax: 0 }) as any; const a = share("a", "Camille", null, { interest: [i("Moi", 900), i("Partenaire", 500)] });
    expect(joinInterest(a, share("b", "Sacha", null, { interest: [i("Moi", 520)] })).map((l) => [l.holder, l.grossInterest])).toEqual([["Camille", 900], ["Sacha", 520]]); expect(joinInterest(a, share("b", "Sacha", null)).map((l) => l.holder)).toEqual(["Camille", "Sacha"]);
  });
});

describe("prêt du profil après une fusion", () => {
  const loans = [{ debtId: "nouveau", label: "Prêt maison", type: "house", startYear: 2020, interest: 3000, capital: 6000 }, { debtId: "auto", label: "Prêt auto", type: "car", startYear: 2020, interest: 100, capital: 900 }]; const m = (x: object) => ({ label: "prêt maison", debtId: "ancien", propertyIndex: null, contractYear: 2020, interestPaid: null, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null, ...x }) as any;
  it("retrouvé à son nom ou à son année, jamais au hasard", () => { expect([loanOf(m({}), loans), loanOf(m({ label: "Crédit" }), loans), loanOf(m({ label: "Crédit", contractYear: 2011 }), loans), loanOf(m({ debtId: null }), loans)].map((l) => l?.debtId ?? null)).toEqual(["nouveau", "nouveau", null, null]);
    expect(buildAppData(snap(), [], params, Y).loans).toEqual([]); });
});

describe("rien n'est montré sans les deux accords", () => {
  it("il faut les deux accords, de deux membres présents", async () => {
    const { bothAgreed, viewOf } = await import("@/lib/server/taxSharing"); const m = [{ id: "a", name: "Camille" }, { id: "b", name: "Sacha" }]; const at = "2026-12-31T00:00:00.000Z";
    expect([null, {}, { agreed: { a: at } }, { agreed: { a: at, x: at } }, { agreed: { a: at, b: at } }].map((s) => bothAgreed(s, m))).toEqual([false, false, false, false, true]); expect(bothAgreed({ agreed: { a: at } }, [m[0]])).toBe(false);
    expect(viewOf({ agreed: { a: at }, mode: "joint" }, m)).toEqual({ agreed: ["a"], mode: null });
  });
  it("la seule route qui envoie la fiche de l'autre exige cet accord", async () => {
    const { readFileSync } = await import("node:fs"); const src = (p: string) => readFileSync(p, "utf8");
    expect(/async function getHandler[^}]*?requireCouple\(\{ agreed: true \}\)/.test(src("app/api/tax/couple/route.ts"))).toBe(true); expect(src("app/api/tax/runs/route.ts")).toContain("requireCouple({ agreed: true })");
    for (const p of ["app/api/tax/profile/route.ts", "app/api/salary/route.ts", "app/api/interest/route.ts", "app/api/tax/opportunities/route.ts"]) expect(src(p).match(/requireUser\((?!\{ personal: true \})/g)).toBeNull();
  });
  beforeEach(() => { vi.resetModules(); });
  it("la page Impôts reste personnelle tant que les deux n'ont pas accepté, et le redevient si l'un se retire", async () => {
    const c = await import("@/lib/couple/client"); const base = { me: "a", members: [{ id: "a", name: "Camille" }, { id: "b", name: "Sacha" }], spaceId: "s", from: "2026-12" };
    const scope = (agreed: string[]) => { c.applyCouple({ ...base, tax: { agreed, mode: null } }); return [c.scopeOf("/patrimoine/fiscalite"), c.scopeOf("/parametres/profil-fiscal"), c.activeView("/patrimoine/fiscalite")]; };
    expect(scope([])).toEqual(["me", "me", "a"]); expect(scope(["a"])).toEqual(["me", "me", "a"]); expect(scope(["a", "b"])).toEqual(["choice", "me", null]); expect(scope(["b"])).toEqual(["me", "me", "a"]);
  });
});
