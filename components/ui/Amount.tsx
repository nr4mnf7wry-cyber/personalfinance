// Montant affiché : formatage fr-BE et masquage (mode confidentialité) intégrés.
// Seul moyen d'afficher un montant dans l'interface ; un texte libre contenant des montants passe par <Masked>.
// Symbole monétaire plus petit et atténué que le chiffre (règle commune « relevé ») ; subtle={false} pour l'éviter.
import { formatEur } from "@/lib/format";

export default function Amount({ value, className = "", digits = 2, subtle = true }: { value: number; className?: string; digits?: number; subtle?: boolean }) {
  const s = formatEur(value, digits);
  if (!subtle) return <span className={`money tabular-nums ${className}`}>{s}</span>;
  const m = s.match(/^(.*?)[\s\u00a0\u202f]?€$/);
  return <span className={`money tabular-nums ${className}`}>{m ? <>{m[1]}<span className="amt-sym">€</span></> : s}</span>;
}
