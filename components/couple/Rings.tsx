"use client";
// Compte à deux : un anneau par personne (or, bleu), deux anneaux entrelacés pour le couple. Le même signe partout :
// menu, panneau du patrimoine, lignes, formulaires.
import clsx from "clsx";
import { useCouple } from "@/lib/couple/client";
import type { Owner } from "@/lib/couple/names";

export type RingKind = "a" | "b" | "both";
export function Rings({ kind, size = 18, className }: { kind: RingKind; size?: number; className?: string }) {
  const w = kind === "both" ? 27 : 18;
  return (
    <svg width={(size * w) / 18} height={size} viewBox={`0 0 ${w} 18`} fill="none" aria-hidden="true" className={clsx("rings shrink-0", className)}>
      {kind !== "b" && <circle className="ring-a" cx="9" cy="9" r="6.6" strokeWidth="2.2" />}
      {kind !== "a" && <circle className="ring-b" cx={kind === "both" ? 18 : 9} cy="9" r="6.6" strokeWidth="2.2" />}
    </svg>
  );
}
export function useRing() {
  const { members } = useCouple();
  return (id: Owner | undefined): RingKind => (id == null ? "both" : members?.[0]?.id === id ? "a" : "b");
}
/** À qui est cette ligne. Rien pour un compte seul. */
export function OwnerMark({ owner, label = false, size = 16 }: { owner: Owner | undefined; label?: boolean; size?: number }) {
  const { members, nameOf } = useCouple(); const ring = useRing();
  if (!members) return null;
  const name = nameOf(owner) ?? "À deux";
  return <span className="owner-mark" title={name}><Rings kind={ring(owner)} size={size} />{label ? <span>{name}</span> : <span className="sr-only">{name}</span>}</span>;
}
