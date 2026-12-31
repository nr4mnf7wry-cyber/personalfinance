// Deux catégories de dépense de même intitulé (fixe et variable, ou écrites autrement) : à réunir, jamais en silence.
import type { useConfirm } from "@/components/ui/Dialog";
import { errorOf, sendJson } from "@/lib/api";
import { sameNameKey } from "@/lib/fplan/adapters";

type Cat = { id: string; name: string; group: string; archived?: boolean; isAdjustment?: boolean; order?: number };
export type Twin = { key: string; keep: Cat; drop: Cat };

/** La charge fixe garde la ligne (même règle que le plan) ; sinon la première. `apart` : noms que vous gardez séparés. */
export function sameNames(cats: Cat[], apart: string[] = []): Twin[] {
  const by = new Map<string, Cat[]>();
  for (const c of cats) if ((c.group === "fixes" || c.group === "variables") && !c.archived && !c.isAdjustment) { const k = sameNameKey(c.name); by.set(k, [...(by.get(k) ?? []), c]); }
  return Array.from(by.entries()).flatMap(([key, list]) => {
    if (list.length < 2 || apart.includes(key)) return [];
    const keep = list.find((c) => c.group === "fixes") ?? list[0];
    return list.filter((c) => c !== keep).map((drop) => ({ key, keep, drop }));
  });
}

export const unite = async (from: { id: string }, into: { id: string }): Promise<string | null> => {
  const r = await sendJson(`/api/categories/${from.id}/unite`, "POST", { into: into.id }).catch(() => null);
  return r?.ok ? null : errorOf(r, "Réunion impossible");
};

/** Modifie une catégorie ; nom déjà pris → propose de réunir les deux lignes. Renvoie l'erreur à afficher, sinon null. */
export async function patchCategory(cat: { id: string; name: string }, data: object, confirm: ReturnType<typeof useConfirm>): Promise<string | null> {
  const r = await sendJson(`/api/categories/${cat.id}`, "PATCH", data).catch(() => null); if (r?.ok) return null;
  const b = r?.status === 409 ? await r.clone().json().catch(() => null) : null;
  if (b?.code !== "SAME_NAME" || !b.into) return errorOf(r, "La modification a échoué");
  if (!(await confirm({ title: `Réunir « ${cat.name} » et « ${b.into.name} » ?`, message: "Les montants des deux lignes sont additionnés, pour tous les mois.", confirmLabel: "Réunir" }))) return null;
  return unite(cat, b.into);
}
