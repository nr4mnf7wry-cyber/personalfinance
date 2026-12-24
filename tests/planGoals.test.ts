// Plan unifié : hypothèses (capacité = épargne réelle moyenne) et sources des objectifs (cascade / parts fixes).
import { describe, it, expect } from "vitest";
import { feasibilityCheck, planGoal } from "@/lib/goals/plan";
import { allocateGoals, type SourceValue } from "@/lib/goals/sources";
import { averageRealSavings, blendedReturn, effectiveAssumptions } from "@/lib/plan/assumptions";

const months = [
  { year: 2026, month: 6, epargne: 500 }, { year: 2026, month: 7, epargne: null }, { year: 2026, month: 8, epargne: 700 },
  { year: 2026, month: 9, epargne: 300 }, { year: 2026, month: 10, epargne: 900 }, { year: 2026, month: 11, epargne: 600 }, { year: 2026, month: 12, epargne: 5000 },
];
describe("hypothèses", () => {
  it("capacité = moyenne des 6 derniers mois complets connus (mois en cours exclu)", () => {
    const a = averageRealSavings(months, new Date(2026, 11, 20));
    expect(a.months).toBe(5); expect(a.value).toBe(600);
  });
  it("moins de 3 mois : inconnue, jamais 0", () => {
    expect(averageRealSavings(months.slice(0, 2), new Date(2026, 11, 20)).value).toBeNull();
  });
  it("valeur saisie prioritaire ; défauts signalés comme tels", () => {
    const auto = { savings: averageRealSavings(months, new Date(2026, 11, 20)) };
    const e = effectiveAssumptions(undefined, auto);
    expect(e.savingsCapacity).toBe(600); expect(e.capacitySource).toBe("moyenne"); expect(e.isDefault.assets).toBe(true);
    const e2 = effectiveAssumptions({ savingsCapacity: 450, inflationPct: 2.5, assets: { equity: { expectedReturnPct: 7, volatilityPct: 16 } } }, auto);
    expect(e2.savingsCapacity).toBe(450); expect(e2.capacitySource).toBe("saisie"); expect(e2.assets.equity.expectedReturnPct).toBe(7); expect(e2.assets.bond.expectedReturnPct).toBe(2.5);
  });
  it("rendement pondéré", () => {
    const e = effectiveAssumptions(undefined, { savings: averageRealSavings([], new Date()) });
    expect(blendedReturn(e.assets, { equity: 50, bond: 50, cash: 0, real_estate: 0 })).toBe(4.25);
  });
});

describe("sources des objectifs", () => {
  const values = new Map<string, SourceValue>([
    ["account:a1", { key: "account:a1", label: "Épargne", value: 10000, asOf: "2026-11-30" }],
    ["position:i1", { key: "position:i1", label: "ETF", value: 5000, asOf: "2026-12-20" }],
    ["account:a2", { key: "account:a2", label: "Compte 2", value: null, asOf: null, reason: "Solde du compte inconnu" }],
  ]);
  const g = (id: string, priority: number, target: number | null, sources: any[], contributions: any[] = []) => ({ id, name: id, priority, target, sources, contributions });
  it("cascade par priorité sur une source partagée", () => {
    const r = allocateGoals([g("b", 2, 8000, [{ kind: "account", ref: "a1" }]), g("a", 1, 6000, [{ kind: "account", ref: "a1" }])], values, "priority");
    expect(r.get("a")!.current).toBe(6000); expect(r.get("b")!.current).toBe(4000);
    expect(r.get("b")!.parts[0]).toMatchObject({ rank: 2, sourceValue: 10000, amount: 4000 });
  });
  it("parts fixes ; dépassement de 100 % signalé ; part manquante = inconnu", () => {
    const r = allocateGoals([g("a", 1, null, [{ kind: "account", ref: "a1", pct: 70 }]), g("b", 2, null, [{ kind: "account", ref: "a1", pct: 40 }]), g("c", 3, null, [{ kind: "account", ref: "a1" }])], values, "fixed");
    expect(r.get("a")!.current).toBe(7000); expect(r.get("b")!.current).toBe(4000);
    expect(r.get("a")!.reasons.join()).toContain("dépassent 100 %");
    expect(r.get("c")!.current).toBeNull();
  });
  it("versements payés après la date de valeur ajoutés (jamais ceux déjà dans le solde)", () => {
    const r = allocateGoals([g("a", 1, 20000, [{ kind: "account", ref: "a1" }], [{ year: 2026, month: 11, amount: 300, source: "plan" }, { year: 2026, month: 12, amount: 300, source: "plan" }])], values, "priority");
    expect(r.get("a")!.contributionsAfter).toBe(300); expect(r.get("a")!.current).toBe(10300);
  });
  it("source inconnue ou absente : montant inconnu + raison", () => {
    const r = allocateGoals([g("a", 1, 1000, [{ kind: "account", ref: "a2" }]), g("b", 1, 1000, [])], values, "priority");
    expect(r.get("a")!.current).toBeNull(); expect(r.get("a")!.reasons).toContain("Solde du compte inconnu");
    expect(r.get("b")!.current).toBeNull(); expect(r.get("b")!.reasons).toContain("Aucune source liée");
  });
});

describe("contrôle d'ensemble des objectifs", () => {
  const today = new Date(2026, 11, 20);
  const mk = (id: string, priority: number, target: number, current: number, date: Date) => { const input = { id, name: id, type: "project" as const, priority, target, current, targetDate: date, monthlyPlanned: null, expectedReturnPct: null };
    return { id, name: id, priority, input, plan: planGoal(input, null, today) }; };
  const gs = [mk("Mariage", 1, 12000, 0, new Date(2027, 11, 1)), mk("Voiture", 2, 6000, 0, new Date(2027, 5, 1))];
  it("somme des versements requis vs capacité, options calculées", () => {
    const r = feasibilityCheck(gs, 1200, today);
    expect(r.required).toBe(1000 + 1000); expect(r.gap).toBe(800); expect(r.ok).toBe(false);
    expect(r.options[0]).toMatchObject({ kind: "capacity", value: 800 });
    const delay = r.options.find((o) => o.kind === "delay")!; expect(delay.goalId).toBe("Voiture"); expect(delay.value).toBe(24); // 200 €/mois → 30 mois au lieu de 6
  });
  it("capacité inconnue : pas de verdict", () => { expect(feasibilityCheck(gs, null, today).ok).toBeNull(); });
});
