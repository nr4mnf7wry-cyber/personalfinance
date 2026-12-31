import { randomBytes } from "node:crypto";
import { describe, it, expect } from "vitest";
import { evaluateInsights, applyStates, InsightContext } from "@/lib/finance/insightsEngine";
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
    expect(evaluateInsights({ ...base, closedMonths: [], brandNew: true })).toEqual([]); // compte neuf : rien en retard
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

