"use client";
// Compte affiché : les deux ensemble (par défaut) ou un prénom. En Saisie et en Fiscalité la vue est fixe : elle est indiquée, pas proposée.
// Pas encore à deux (proposition reçue ou envoyée, fusion prévue plus tard) : l'état, à la même place, avec le lien pour y répondre.
import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Rings, useRing } from "@/components/couple/Rings";
import { canPreview, chooseLens, chooseView, isMonthPage, previewOn, scopeOf, useCouple } from "@/lib/couple/client";
import { ymLabel } from "@/lib/couple/period";
import { refreshPreview } from "@/lib/couple/preview";
import { openMonth } from "@/lib/hooks/usePeriod";

export default function ViewSwitch({ path, wide = false }: { path: string; wide?: boolean }) {
  const { members, me, view, pending, tax } = useCouple(); const ring = useRing(); const router = useRouter();
  // Fusion prévue plus tard : son compte, ou déjà les mois à deux (sur une page qui ne peut pas les montrer : le premier mois commun)
  if (pending?.kind === "scheduled" && pending.from && pending.members?.length === 2 && (!wide || canPreview(path) || path === "/dashboard")) {
    const both = previewOn(path), from = pending.from, mine = pending.members.find((m) => m.id === pending.me)!;
    const toBoth = () => { chooseLens("both"); if (!canPreview(path)) router.push(`/plan?periode=${from}`); else if (isMonthPage(path) && !previewOn(path)) openMonth(from); };
    return (
      <div role="radiogroup" aria-label="Compte affiché" className={clsx("view-switch is-two", wide && "is-wide")}>
        <button type="button" role="radio" aria-checked={!both} onClick={() => { if (both) chooseLens("own"); }}><Rings kind={pending.members[0].id === mine.id ? "a" : "b"} size={17} /><span className="side-label truncate">{mine.name}</span></button>
        <button type="button" role="radio" aria-checked={both} onClick={toBoth} onPointerEnter={() => { refreshPreview().catch(() => {}); }}><Rings kind="both" size={17} /><span className="side-label truncate">À deux<small>dès {ymLabel(from)}</small></span></button>
      </div>
    );
  }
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
