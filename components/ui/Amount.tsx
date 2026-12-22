// Montant affiché : formatage fr-BE et masquage (mode confidentialité) intégrés.
// Seul moyen d'afficher un montant dans l'interface ; un texte libre contenant des montants passe par <Masked>.
import { formatEur } from "@/lib/format";

export default function Amount({ value, className = "", digits = 2 }: { value: number; className?: string; digits?: number }) {
  return <span className={`money tabular-nums ${className}`}>{formatEur(value, digits)}</span>;
}
