"use client";
// Compte à deux : les revenus de la Saisie, rangés sous chaque prénom. Les charges restent une seule liste.
import { useMemo } from "react";
import { Rings, useRing } from "@/components/couple/Rings";
import Amount from "@/components/ui/Amount";
import { useCouple } from "@/lib/couple/client";
import { shortRevenue, type Owner } from "@/lib/couple/names";

type Cat = { name: string; group: string; ownerId?: Owner };
export type RevenueGroup<T> = { owner: Owner; name: string; items: T[] };
/** null pour un compte seul. `short` : nom sans le prénom ajouté (« Salaire Camille » → « Salaire »). */
export function useRevenueOwners(cats: Cat[]) {
  const { members } = useCouple();
  return useMemo(() => {
    if (!members) return null;
    const owner = new Map(cats.filter((c) => c.group === "revenus").map((c) => [c.name, c.ownerId ?? null]));
    const nameOf = (id: Owner) => members.find((m) => m.id === id)?.name ?? null;
    const ownerOf = (category: string): Owner => owner.get(category) ?? null;
    return {
      ownerOf, short: (category: string) => shortRevenue(category, nameOf(ownerOf(category))),
      /** Les deux prénoms toujours présents, le couple seulement s'il a un revenu commun */
      group<T>(items: T[], category: (t: T) => string): RevenueGroup<T>[] {
        const of = (o: Owner) => items.filter((t) => ownerOf(category(t)) === o); const both = of(null);
        return [...members.map((m) => ({ owner: m.id as Owner, name: m.name, items: of(m.id) })), ...(both.length ? [{ owner: null, name: "À deux", items: both }] : [])];
      },
    };
  }, [members, cats]);
}
export type RevenueOwners = NonNullable<ReturnType<typeof useRevenueOwners>>;
export function RevenueHead({ owner, name, total }: { owner: Owner; name: string; total?: number }) {
  const ring = useRing();
  return <span className="revenue-head"><Rings kind={ring(owner)} size={16} /><span>{name}</span>{total != null && <span className="ml-auto tabular-nums"><Amount value={total} digits={0} subtle /></span>}</span>;
}
