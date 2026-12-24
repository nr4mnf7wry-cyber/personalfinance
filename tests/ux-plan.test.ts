import { describe, expect, it } from "vitest";
import { goalVerdict } from "@/lib/goals/verdict";
import { savingsStatus } from "@/lib/plan/savingsStatus";
import { lastAmountFor } from "@/lib/planner/model";
describe("glisser une catégorie : dernier montant repris", () => {
  const days = [
    { date: "2026-12-03", category: "Carburant", group: "variables", amount: 60 },
    { date: "2026-12-18", category: "Carburant", group: "variables", amount: 72.5 },
    { date: "2026-12-20", category: "Courses", group: "variables", amount: 40 },
    { date: "2026-12-21", category: "Carburant", group: "variables", amount: 90, pending: true },
  ];
  it("prend la dépense la plus récente de la catégorie (hors saisie en cours)", () => expect(lastAmountFor(days, "Carburant", "variables")).toBe(72.5));
  it("null quand la catégorie n'a aucune dépense connue, jamais 0", () => expect(lastAmountFor(days, "Restaurants", "variables")).toBeNull());
  it("ne mélange pas les groupes", () => expect(lastAmountFor(days, "Carburant", "revenus")).toBeNull());
});

describe("épargne du mois : atteinte ou non", () => {
  it("atteinte quand l'épargne mesurée couvre l'épargne visée", () => expect(savingsStatus(950, 800, null)).toEqual({ kind: "reached", realised: 950, target: 800, over: 150 }));
  it("manque calculé au centime", () => expect(savingsStatus(612.4, 800, null)).toEqual({ kind: "short", realised: 612.4, target: 800, missing: 187.6 }));
  it("en attente tant que le solde de fin de mois manque (jamais 0)", () => expect(savingsStatus(null, 800, "Solde de fin de mois non confirmé")).toEqual({ kind: "pending", target: 800, reason: "Solde de fin de mois non confirmé" }));
  it("sans objectif : seulement l'épargne mesurée", () => expect(savingsStatus(300, null, null)).toEqual({ kind: "no_target", realised: 300 }));
});

describe("objectif : verdict", () => {
  const base = { remaining: 82609, monthsLeft: 0, required: null, pct: 0.174, completion: new Date(2033, 10, 1), feasibility: "not_feasible" as const, reasons: [], milestones: [],
    options: [{ kind: "delay" as const, label: "", value: 83 }, { kind: "reduce" as const, label: "", value: 82610 }] };
  it("échéance dépassée : signalée, date au rythme prévu et choix chiffrés", () => {
    const v = goalVerdict(base, { target: 100000, current: 17391, targetDate: new Date(2026, 11, 1) }, 1000);
    expect(v).toMatchObject({ kind: "late", tone: "negative", passed: true, monthly: 1000, choices: [{ kind: "delay", value: 83 }, { kind: "reduce", value: 82610 }] });
  });
  it("atteint", () => expect(goalVerdict({ ...base, feasibility: "done", options: [] }, { target: 1, current: 1, targetDate: null }, null)).toEqual({ kind: "done" }));
  it("montant actuel inconnu : jamais 0", () => expect(goalVerdict({ ...base, feasibility: "unknown" }, { target: 1000, current: null, targetDate: null }, 100)).toEqual({ kind: "no_current" }));
});
