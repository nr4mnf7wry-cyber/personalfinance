import { describe, expect, it } from "vitest";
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
