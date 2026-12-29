import { describe, expect, it } from "vitest";
import { goalVerdict, goalView } from "@/lib/goals/verdict";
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

describe("objectif : verdict (d'après le plan)", () => {
  // Avant : verdict tiré de l'ancien calcul à intérêts composés (échéance en mois, « décaler de 83 mois ») ; désormais
  // statut, année d'atteinte et options viennent de goalOutcomes (plan pluriannuel).
  const outcome = { id: "w", fundedByYear: { 2027: 6000, 2028: 6000 }, valueByYear: { 2027: 23000, 2028: 29500 }, completionYear: 2033, completionBeyondHorizon: true,
    probability: 0.31, status: "not_feasible" as const, gap: 82610, explain: { steps: [], monthsUsed: [], flags: [] },
    options: [{ kind: "increase" as const, perMonth: 120, year: 2027 }, { kind: "delay" as const, year: 2033 }, { kind: "cut_pillar" as const, pillar: "plaisir" as const, pct: 8 }] };
  const today = new Date(2026, 11, 29);
  it("échéance dépassée : signalée, année du plan et options chiffrées", () => {
    const v = goalVerdict(goalView(outcome, { target: 100000, current: 17391 }, 2027), { target: 100000, current: 17391, targetDate: new Date(2026, 10, 1) }, today);
    expect(v).toMatchObject({ kind: "late", tone: "negative", passed: true, deadlineYear: 2026, year: 2033, beyond: true, perMonth: 500,
      choices: [{ kind: "increase", perMonth: 120, year: 2027 }, { kind: "delay", year: 2033 }, { kind: "cut_pillar", pillar: "plaisir", pct: 8 }] });
  });
  it("atteint", () => expect(goalVerdict(goalView(outcome, { target: 1, current: 1 }, 2027), { target: 1, current: 1, targetDate: null })).toEqual({ kind: "done" }));
  it("montant actuel inconnu : jamais 0", () => expect(goalVerdict(goalView(outcome, { target: 1000, current: null }, 2027), { target: 1000, current: null, targetDate: null })).toEqual({ kind: "no_current" }));
  it("hors du plan : aucun calcul de remplacement", () => {
    const v = goalView(null, { target: 1000, current: 100 }, 2027);
    expect(v).toMatchObject({ status: "unknown", inPlan: false, completionYear: null, perMonth: null });
    expect(goalVerdict(v, { target: 1000, current: 100, targetDate: null })).toEqual({ kind: "no_plan" });
  });
});
