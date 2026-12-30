"use client";
// Compte à deux : les revenus de la Saisie, rangés sous chaque prénom. Les charges restent une seule liste.
import { createContext, useContext, useMemo } from "react";
import { OwnerMark, Rings, useRing } from "@/components/couple/Rings";
import Amount from "@/components/ui/Amount";
import { activeView, useCouple } from "@/lib/couple/client";
import { shortRevenue, type Owner } from "@/lib/couple/names";

type Cat = { name: string; group: string; ownerId?: Owner };
export type RevenueGroup<T> = { owner: Owner; name: string; items: T[] };
/** null pour un compte seul. `short` : nom sans le prénom ajouté (« Salaire Camille » → « Salaire »). */
export function useRevenueOwners(cats: Cat[]) {
  const { members } = useCouple(); const only = activeView(); // vue d'un prénom : ses revenus seulement
  return useMemo(() => {
    if (!members) return null;
    const owner = new Map(cats.filter((c) => c.group === "revenus").map((c) => [c.name, c.ownerId ?? null]));
    const nameOf = (id: Owner) => members.find((m) => m.id === id)?.name ?? null;
    const ownerOf = (category: string): Owner => owner.get(category) ?? null;
    return {
      ownerOf, colorOf: (category: string) => { const i = members.findIndex((m) => m.id === ownerOf(category)); return i < 0 ? null : `rgb(var(--own-${i ? "b" : "a"}))`; },
       short: (category: string) => shortRevenue(category, nameOf(ownerOf(category))),
      /** Les deux prénoms toujours présents, le couple seulement s'il a un revenu commun */
      group<T>(items: T[], category: (t: T) => string): RevenueGroup<T>[] {
        const of = (o: Owner) => items.filter((t) => ownerOf(category(t)) === o); const both = of(null);
        return [...members.filter((m) => !only || m.id === only).map((m) => ({ owner: m.id as Owner, name: m.name, items: of(m.id) })), ...(both.length ? [{ owner: null, name: "À deux", items: both }] : [])];
      },
    };
  }, [members, cats, only]);
}
export type RevenueOwners = NonNullable<ReturnType<typeof useRevenueOwners>>;
/** Calendrier : à qui est un revenu daté (deux « Salaire » le même mois se distinguent d'un coup d'œil). */
export const RevenueContext = createContext<RevenueOwners | null>(null);
export function RevenueName({ name, group, category, mark = true }: { name: string; group: string; category: string; mark?: boolean }) {
  const owners = useContext(RevenueContext);
  if (!owners || group !== "revenus") return <>{name}</>;
  return <>{mark && <><OwnerMark owner={owners.ownerOf(category)} size={11} /> </>}{name === category ? owners.short(name) : name}</>;
}
export function RevenueHead({ owner, name, total }: { owner: Owner; name: string; total?: number }) {
  const ring = useRing();
  return <span className="revenue-head"><Rings kind={ring(owner)} size={16} /><span>{name}</span>{total != null && <span className="ml-auto tabular-nums"><Amount value={total} digits={0} subtle /></span>}</span>;
}
