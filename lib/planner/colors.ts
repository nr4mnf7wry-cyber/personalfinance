// Couleur de catégorie d'un poste (barre de 3 px à gauche des pastilles) — jetons de la palette uniquement.
import type { Pillar } from "@/lib/calendar/month";
import type { Item } from "@/lib/planner/model";
import { VIZ } from "@/lib/theme";

export const PILLAR_COLOR: Record<Pillar | "fixes" | "none", string> = { essentiel: VIZ[0], plaisir: VIZ[1], culture: VIZ[2], imprevu: VIZ[3], fixes: "rgb(var(--c-gray-400))", none: "rgb(var(--c-gray-300))" };
export function colorOf(it: Pick<Item, "group" | "category">, pillarOf: (category: string) => Pillar | null): string {
  if (it.group === "revenus") return "rgb(var(--c-positive))";
  if (it.group === "epargne") return "rgb(var(--c-accent))";
  if (it.group === "fixes") return PILLAR_COLOR.fixes;
  return PILLAR_COLOR[pillarOf(it.category) ?? "none"];
}
