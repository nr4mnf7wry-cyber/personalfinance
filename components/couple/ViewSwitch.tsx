"use client";
// Compte affiché : les deux ensemble (par défaut) ou un prénom. En Saisie et en Fiscalité la vue est fixe : elle est indiquée, pas proposée.
// Pas encore à deux (proposition reçue ou envoyée, fusion prévue plus tard) : l'état, à la même place, avec le lien pour y répondre.
import clsx from "clsx";
import Link from "next/link";
import { Rings, useRing } from "@/components/couple/Rings";
import { chooseView, scopeOf, useCouple } from "@/lib/couple/client";
import { ymLabel } from "@/lib/couple/period";

export default function ViewSwitch({ path, wide = false }: { path: string; wide?: boolean }) {
  const { members, me, view, pending, tax } = useCouple(); const ring = useRing();
  if (!members) return pending && <Link href="/parametres/foyer" className={clsx("view-pending", wide && "is-wide", pending.kind === "invited" && "is-ask")}><Rings kind="both" size={20} />
    <span className="side-label min-w-0">{pending.kind === "scheduled" ? `À deux dès ${pending.from ? ymLabel(pending.from) : "bientôt"}` : pending.kind === "invited" ? `${pending.name ?? "Votre partenaire"} vous propose un compte à deux` : pending.name ? `En attente de ${pending.name}` : "Compte à deux : code à donner"}</span></Link>;
  const scope = scopeOf(path); const shown = scope === "me" ? me : scope === "both" ? null : view;
  // L'autre personne propose de compter les impôts ensemble : la réponse se donne sur la page Impôts
  const asker = tax?.agreed.length === 1 && tax.agreed[0] !== me ? members.find((m) => m.id !== me) : null;
  const ask = asker && !/^\/patrimoine\/fiscalite/.test(path) && <Link href="/patrimoine/fiscalite" className={clsx("view-pending is-ask", wide && "is-wide")}><Rings kind="both" size={20} /><span className="side-label min-w-0">{asker.name} propose de compter vos impôts ensemble</span></Link>;
  if (wide && scope !== "choice") return ask || null; // mobile : rien à choisir ici, le panneau indique déjà de qui sont les chiffres
  const options = [members[0], { id: null, name: "À deux" }, members[1]];
  return (<>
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
    {ask}
  </>);
}
