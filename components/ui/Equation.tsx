// Une ligne de calcul lisible : « Liquidités 12 400 + Placements 48 200 − Dettes 160 000 ».
// Présentation des chiffres déjà calculés par la page (aucun calcul ici). Termes inconnus : « — ».
import Amount from "@/components/ui/Amount";

export type Term = { label: string; value: number | null; sign?: "+" | "−"; href?: string };
export default function Equation({ terms, label = "Calcul" }: { terms: Term[]; label?: string }) {
  return (
    <p className="statement-equation" role="group" aria-label={label}>
      {terms.map((t, i) => (
        <span key={t.label} className="inline-flex items-baseline gap-1.5">
          {i > 0 && <span className="statement-op" aria-hidden="true">{t.sign ?? "+"}</span>}
          {i > 0 && <span className="sr-only">{t.sign === "−" ? "moins" : "plus"}</span>}
          <span className="statement-term is-static">
            <span className="statement-term-label">{t.label}</span>
            <span className="statement-term-value">{t.value == null ? "—" : <Amount value={t.value} digits={0} />}</span>
          </span>
        </span>
      ))}
    </p>
  );
}
