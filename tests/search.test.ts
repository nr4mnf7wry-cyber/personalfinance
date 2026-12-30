import { describe, test, expect } from "vitest";
import { CONCEPTS } from "@/lib/help/concepts";
import { indexOf, search } from "@/lib/search/fuzzy";

const idx = CONCEPTS.map((c) => indexOf(c.id, [c.title, c.short, ...(c.synonyms ?? [])]));
describe("recherche floue FR/NL/EN", () => {
  test("même résultat en français, néerlandais et anglais", () => {
    for (const q of ["épargne-pension", "pensioensparen", "pension savings", "epargne pension"]) expect(search(idx, q)[0]).toBe("epargne-pension");
  });
  test("tolère accents et fautes de frappe", () => {
    expect(search(idx, "meerwaardebelastnig")[0]).toBe("plus-values");
    expect(search(idx, "precompte immobilier")[0]).toBe("precompte-immobilier");
    expect(search(idx, "maison")).toContain("actifs");
  });
  test("requête vide : aucun résultat ; mot introuvable : aucun résultat", () => {
    expect(search(idx, "")).toEqual([]);
    expect(search(idx, "zzzzqq")).toEqual([]);
  });
});
