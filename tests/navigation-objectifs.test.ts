// Menu (ordre, sous-pages), ajout rapide d'un objectif, chiffre animé (valeur finale exacte), nom unique.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { quickGoal } from "@/lib/goals/quick";
import { goalCreateSchema } from "@/lib/goals/schema";
import { easeOut } from "@/lib/hooks/useCountUp";
import { SECTIONS } from "@/lib/navigation";

describe("menu", () => {
  it("Vue d'ensemble, puis Patrimoine, puis Plan ; Objectifs n'est plus une page", () => {
    expect(SECTIONS.map((s) => s.href)).toEqual(["/dashboard", "/patrimoine", "/plan"]);
    expect(SECTIONS.flatMap((s) => s.tabs ?? []).map((t) => t.href)).not.toContain("/plan/objectifs");
  });
  it("les anciennes adresses des objectifs mènent au Plan annuel", () => {
    const src = readFileSync("next.config.js", "utf8");
    expect(src).toContain('{ source: "/plan/objectifs", destination: "/plan/annuel"');
    expect(src).not.toContain('destination: "/plan/objectifs');
  });
});

describe("ajout rapide d'un objectif", () => {
  const x = { name: " Japon ", amount: 4000, date: "2028-05", kind: "spend" as const, priority: 2 };
  it("à dépenser → projet ; à garder → épargne ; accepté par l'API", () => {
    const a = quickGoal(x)!; expect(a).toMatchObject({ name: "Japon", type: "project", targetAmount: 4000, targetDate: "2028-05-01" });
    expect(quickGoal({ ...x, kind: "keep" })!.type).toBe("wealth");
    for (const k of ["spend", "keep"] as const) expect(goalCreateSchema.safeParse(quickGoal({ ...x, kind: k })).success).toBe(true);
  });
  it("incomplet → rien (jamais 0 ni date inventée)", () => {
    for (const p of [{ name: " " }, { amount: null }, { amount: 0 }, { date: "" }]) expect(quickGoal({ ...x, ...p })).toBeNull();
  });
});

it("chiffre animé : finit exactement à la valeur", () => { expect(easeOut(0)).toBe(0); expect(easeOut(1)).toBe(1); expect(easeOut(3)).toBe(1); });
