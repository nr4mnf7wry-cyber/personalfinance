import { randomBytes } from "node:crypto";
import { describe, it, expect } from "vitest";
import { computeMonthTotals } from "@/lib/finance/aggregate";
import { assetValue, ownedShare, beneficiaryIssues, estateTotals, EstateAsset } from "@/lib/finance/estate";
import { evaluateInsights, applyStates, InsightContext } from "@/lib/finance/insightsEngine";
import { buildMonthlyReview, isMonthComplete } from "@/lib/finance/monthlyReview";
import { encrypt, decrypt, encryptionAvailable } from "@/lib/server/crypto";

const now = new Date(2026, 11, 20);
const base: InsightContext = {
  now, budgetRows: [], closedMonths: [{ year: 2026, month: 11, savingsRate: 20, hasEntries: true, hasBalances: true }],
  holdings: [], drift: [], pension: null, simulatedGoals: [],
};

describe("moteur de signaux", () => {
  it("rien à signaler", () => { expect(evaluateInsights(base)).toEqual([]); });
  it("dépassement de budget : seuil et gravité", () => {
    const r = evaluateInsights({ ...base, budgetRows: [{ name: "Courses", budget: 300, actual: 340 }, { name: "Sorties", budget: 100, actual: 150 }, { name: "Loyer", budget: 900, actual: 900 }] });
    expect(r.map((x) => [x.subjectKey, x.severity])).toEqual([["2026-12:Sorties", "action"], ["2026-12:Courses", "attention"]]);
    expect(evaluateInsights({ ...base, budgetRows: [{ name: "Courses", budget: 300, actual: 340 }] }, { budget_overrun: { threshold: 20 } })).toEqual([]);
  });
  it("taux d'épargne bas N mois de suite (mois inconnus ignorés)", () => {
    const m = (month: number, r: number | null) => ({ year: 2026, month, savingsRate: r, hasEntries: true, hasBalances: r != null });
    expect(evaluateInsights({ ...base, closedMonths: [m(8, 5), m(9, 8), m(10, null), m(11, 4)] }).some((x) => x.ruleKey === "savings_rate_low")).toBe(true);
    expect(evaluateInsights({ ...base, closedMonths: [m(8, 5), m(9, 15), m(10, null), m(11, 4)] }).some((x) => x.ruleKey === "savings_rate_low")).toBe(false);
  });
  it("saisie du mois précédent incomplète", () => {
    const r = evaluateInsights({ ...base, closedMonths: [{ year: 2026, month: 11, savingsRate: null, hasEntries: true, hasBalances: false }] });
    expect(r[0].ruleKey).toBe("entry_incomplete"); expect(r[0].explanation).toContain("soldes");
    expect(evaluateInsights({ ...base, closedMonths: [] })[0].subjectKey).toBe("2026-11");
  });
  it("échéance d'épargne-pension (jours restants paramétrés)", () => {
    const r = evaluateInsights({ ...base, pension: { remaining: 300, deadline: new Date(2026, 11, 31) } });
    expect(r[0].ruleKey).toBe("tax_deadline"); expect(r[0].severity).toBe("action");
    expect(evaluateInsights({ ...base, pension: { remaining: 0, deadline: new Date(2026, 11, 31) } })).toEqual([]);
  });
  it("règle désactivée par l'utilisateur", () => {
    expect(evaluateInsights({ ...base, holdings: [{ name: "X", status: "stale", priceDate: "2026-01-01" }] }, { stale_price: { enabled: false } })).toEqual([]);
  });
  it("ignorer / reporter", () => {
    const list = evaluateInsights({ ...base, holdings: [{ name: "X", status: "missing_price", priceDate: null }] });
    expect(applyStates(list, [{ ruleKey: "stale_price", subjectKey: "X", status: "dismissed", snoozedUntil: null }], now)).toEqual([]);
    expect(applyStates(list, [{ ruleKey: "stale_price", subjectKey: "X", status: "snoozed", snoozedUntil: "2026-12-27" }], now)).toEqual([]);
    expect(applyStates(list, [{ ruleKey: "stale_price", subjectKey: "X", status: "snoozed", snoozedUntil: "2026-12-01" }], now)).toHaveLength(1);
  });
  it("objectif compromis selon la dernière simulation", () => {
    expect(evaluateInsights({ ...base, simulatedGoals: [{ name: "Maison", probability: 0.3, at: "2026-12-10T00:00:00Z" }] })[0].ruleKey).toBe("goal_off_track");
  });
});

describe("revue mensuelle", () => {
  const E = (m: number, g: any, c: string, a: number) => ({ year: 2026, month: m, group: g, category: c, amount: a });
  const entries = [8, 9, 10, 11].flatMap((m) => [E(m, "revenus", "S", 3000), E(m, "fixes", "Loyer", 900), E(m, "variables", "Courses", m === 11 ? 500 : 300)]);
  const balances = [8, 9, 10, 11].map((m, k) => ({ year: 2026, month: m, startBalance: 1000 + k * 1500, endBalance: 2500 + k * 1500 }));
  const mt = computeMonthTotals(entries, balances);
  it("mois complet seulement s'il est clos et a ses soldes", () => {
    expect(isMonthComplete(mt.find((t) => t.month === 11), 2026, 11, now)).toBe(true);
    expect(isMonthComplete(mt.find((t) => t.month === 11), 2026, 12, now)).toBe(false);
  });
  it("chiffres traçables et cohérents", () => {
    const r = buildMonthlyReview({ year: 2026, month: 11, now, monthTotals: mt, budget: { totalBudget: 1300, actualBudgeted: 1400 },
      categoryActuals: [{ name: "Courses", actual: 500, avgPrev: 300 }, { name: "Loyer", actual: 900, avgPrev: 900 }],
      netWorth: { start: 5500, end: 7400, liquidDelta: 1500, investDelta: 400, netInvested: 300, debtDelta: 0 }, dividendsNet: 0,
      goals: [{ name: "Apport", target: 20000, current: 7400 }], pension: { year: 2026, remaining: 250, ceiling: 1050 } });
    const all = r.sections.flatMap((s) => s.lines);
    expect(all.every((l) => l.trace.length > 0)).toBe(true);
    expect(all.find((l) => l.text.startsWith("Dépenses"))!.text).toContain("+200");
    expect(all.find((l) => l.text.startsWith("Limites indicatives"))!.tone).toBe("negative");
    expect(all.find((l) => l.text.startsWith("Dont épargne"))!.text).toContain("+100"); // effet de marché = 400 − 300
    expect(r.sections.find((s) => s.title === "Plus grands écarts")!.lines).toHaveLength(1);
    expect(r.sections.find((s) => s.title === "Fiscalité")).toBeTruthy();
  });
});

describe("chiffrement des champs sensibles", () => {
  const key = randomBytes(32).toString("base64");
  it("aller-retour, IV aléatoire, intégrité vérifiée", () => {
    const a = encrypt("Notaire Dupont, 02 123 45 67", key)!, b = encrypt("Notaire Dupont, 02 123 45 67", key)!;
    expect(a).not.toBe(b); expect(a).not.toContain("Dupont");
    expect(decrypt(a, key)).toBe("Notaire Dupont, 02 123 45 67");
    const tampered = a.slice(0, -4) + (a.endsWith("AAAA") ? "BBBB" : "AAAA");
    expect(() => decrypt(tampered, key)).toThrow();
  });
  it("sans clé valide : refus (jamais de stockage en clair)", () => {
    expect(encryptionAvailable("")).toBe(false);
    expect(() => encrypt("x", "courte")).toThrow();
    expect(encrypt("", key)).toBeNull();
  });
  it("mauvaise clé : déchiffrement impossible", () => {
    expect(() => decrypt(encrypt("secret", key), randomBytes(32).toString("base64"))).toThrow();
  });
});

describe("succession : valeurs et quote-parts", () => {
  const A = (x: Partial<EstateAsset>): EstateAsset => ({ id: "a", kind: "bank_account", label: "x", institution: null, linkedType: null, linkedId: null, valueEstimate: 1000, ownershipType: "full", ownershipPct: 100, coOwners: null, contact: null, documentLocation: null, notes: null, beneficiaries: [], ...x });
  const linked = { instruments: { i1: 5000, i2: null }, privates: { p1: 2000 }, debts: { d1: 80000 } };
  it("valeur liée ou saisie ; dettes négatives ; prix manquant = inconnu", () => {
    expect(assetValue(A({ linkedType: "instrument", linkedId: "i1" }), linked)).toBe(5000);
    expect(assetValue(A({ linkedType: "instrument", linkedId: "i2" }), linked)).toBeNull();
    expect(assetValue(A({ linkedType: "debt", linkedId: "d1", kind: "debt" }), linked)).toBe(-80000);
    expect(assetValue(A({ kind: "debt", valueEstimate: 5000 }), linked)).toBe(-5000);
  });
  it("indivision au prorata ; usufruit / nue-propriété non chiffrés", () => {
    expect(ownedShare(A({ ownershipType: "joint", ownershipPct: 50 }), 300000)).toBe(150000);
    expect(ownedShare(A({ ownershipType: "usufruct" }), 300000)).toBeNull();
    const t = estateTotals([A({ valueEstimate: 1000 }), A({ kind: "debt", valueEstimate: 400 }), A({ ownershipType: "bare", valueEstimate: 9 }), A({ kind: "instruction", valueEstimate: 1e6 })], (a) => assetValue(a, linked));
    expect(t).toEqual({ gross: 1000, debts: 400, net: 600, unknown: 1 });
  });
  it("bénéficiaires : parts par rang = 100 %, contrat sans bénéficiaire signalé", () => {
    expect(beneficiaryIssues(A({ kind: "insurance" }))).toHaveLength(1);
    expect(beneficiaryIssues(A({ kind: "insurance", beneficiaries: [{ name: "A", relation: null, sharePct: 50, rank: 1 }, { name: "B", relation: null, sharePct: 40, rank: 1 }] }))[0]).toContain("90");
    expect(beneficiaryIssues(A({ kind: "insurance", beneficiaries: [{ name: "A", relation: null, sharePct: 100, rank: 1 }, { name: "C", relation: null, sharePct: 100, rank: 2 }] }))).toEqual([]);
  });
});
