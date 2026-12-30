// Les trois raisons d'un mouvement du patrimoine net (lib/finance/wealthLines.wealthMoves ou projection) :
// épargné, valeur des actifs, dettes remboursées. Leur somme est exactement la variation affichée au-dessus.
import Signed from "@/components/ui/Signed";

export default function Movers({ saved, revalued, repaid, pooled = 0, label }: { /** vue d'un prénom, mois de la mise en commun */ pooled?: number; saved: number | null; revalued: number | null; repaid: number | null; label: string }) {
  const items = [{ k: "Épargné", v: saved, c: "is-saved" }, { k: "Valeur des actifs", v: revalued, c: "is-value" }, { k: "Dettes remboursées", v: repaid, c: "is-debt" }, ...(Math.abs(pooled) >= 1 ? [{ k: "Mise en commun", v: pooled, c: "is-pooled" }] : [])];
  const max = Math.max(1, ...items.map((i) => Math.abs(i.v ?? 0)));
  return (
    <dl className="movers" aria-label={label}>
      {items.map((i) => (
        <div key={i.k}>
          <dt>{i.k}</dt>
          <dd>{i.v == null ? <span className="text-muted font-normal">à compléter</span> : <Signed value={i.v} neutral />}</dd>
          <span className="mover-bar" aria-hidden="true"><span className={i.c} style={{ width: `${(Math.abs(i.v ?? 0) / max) * 100}%` }} /></span>
        </div>
      ))}
    </dl>
  );
}
