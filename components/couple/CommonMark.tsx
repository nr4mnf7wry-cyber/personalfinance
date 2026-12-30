"use client";
// Repère de la mise en commun sur les courbes : avant, chacun ses chiffres ; après, à deux. Rien pour un compte seul.
import { ReferenceLine } from "recharts";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { useCouple } from "@/lib/couple/client";
import { prevYm } from "@/lib/couple/period";

const chartLabel = (ym: string) => { const [y, m] = ym.split("-").map(Number); return `${MONTH_SHORT[m - 1]} ${String(y).slice(2)}`; };
/** Libellé du mois où placer le repère : premier mois commun (revenus, dépenses) ou veille au soir (soldes, patrimoine). */
export function useCommonMark(kind: "flow" | "stock"): string | null {
  const { from } = useCouple(); return from ? chartLabel(kind === "flow" ? from : prevYm(from)) : null;
}
function MarkLabel({ viewBox, left }: { viewBox?: { x?: number; y?: number }; /** près du bord droit : texte à gauche */ left?: boolean }) {
  const x = viewBox?.x ?? 0, y = (viewBox?.y ?? 0) + 7;
  return (
    <g aria-hidden="true" className="common-mark">
      <circle className="ring-a" cx={x - 3.5} cy={y} r={4.5} strokeWidth={1.8} fill="none" /><circle className="ring-b" cx={x + 3.5} cy={y} r={4.5} strokeWidth={1.8} fill="none" />
      <text x={left ? x - 13 : x + 13} y={y + 4} textAnchor={left ? "end" : "start"}>À deux</text>
    </g>
  );
}
/** À placer directement dans un graphique recharts : {commonMark(label, libellés affichés)} */
export function commonMark(at: string | null | undefined, labels: string[]) {
  return at && labels.indexOf(at) > 0 ? <ReferenceLine x={at} stroke="rgb(var(--c-muted))" strokeOpacity={0.7} strokeDasharray="3 3" label={<MarkLabel left={labels.indexOf(at) > labels.length * 0.75} />} /> : null;
}
