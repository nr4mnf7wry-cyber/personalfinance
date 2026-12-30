"use client";
// Compte affiché : les deux ensemble (par défaut) ou un prénom. En Saisie et en Fiscalité la vue est fixe : elle est indiquée, pas proposée.
import clsx from "clsx";
import { Rings, useRing } from "@/components/couple/Rings";
import { chooseView, scopeOf, useCouple } from "@/lib/couple/client";

export default function ViewSwitch({ path, wide = false }: { path: string; wide?: boolean }) {
  const { members, me, view } = useCouple(); const ring = useRing();
  if (!members) return null;
  const scope = scopeOf(path); const shown = scope === "me" ? me : scope === "both" ? null : view;
  if (wide && scope !== "choice") return null; // mobile : rien à choisir ici, le panneau indique déjà de qui sont les chiffres
  const options = [members[0], { id: null, name: "À deux" }, members[1]];
  return (
    <div role="radiogroup" aria-label="Compte affiché" className={clsx("view-switch", wide && "is-wide", scope !== "choice" && "is-fixed")}>
      {options.map((o) => {
        const on = o.id === shown;
        return (
          <button key={o.id ?? "both"} type="button" role="radio" aria-checked={on} disabled={scope !== "choice" && !on} onClick={() => { if (scope === "choice" && !on) chooseView(o.id); }}>
            <Rings kind={ring(o.id)} size={17} /><span className="side-label truncate">{o.name}</span>
          </button>
        );
      })}
    </div>
  );
}
