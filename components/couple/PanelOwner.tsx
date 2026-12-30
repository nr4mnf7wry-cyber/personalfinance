"use client";
// Dans le panneau bleu nuit de chaque page : de qui sont ces chiffres. Rien pour un compte seul.
import { usePathname } from "next/navigation";
import { Rings, useRing } from "@/components/couple/Rings";
import { scopeOf, useCouple } from "@/lib/couple/client";
import type { Owner } from "@/lib/couple/names";

export default function PanelOwner({ owner }: { owner?: Owner }) {
  const { members, me, view, nameOf } = useCouple(); const ring = useRing(); const path = usePathname() ?? "/";
  if (!members) return null;
  const scope = scopeOf(path); const shown: Owner = owner !== undefined ? owner : scope === "me" ? me : scope === "both" ? null : view;
  return <p className="panel-owner"><Rings kind={ring(shown)} size={22} /><span>{shown == null ? members.map((m) => m.name).join(" et ") : nameOf(shown)}</span></p>;
}
