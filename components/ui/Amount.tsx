// Montant affiché : formatage fr-BE et masquage (mode confidentialité) intégrés.
// Seul moyen d'afficher un montant dans l'interface ; un texte libre contenant des montants passe par <Masked>.
// Symbole monétaire plus petit et atténué que le chiffre (règle commune « relevé ») ; subtle={false} pour l'éviter.
// `currency` : devise du montant (EUR par défaut) — un montant en USD ou GBP ne s'affiche jamais avec « € ».
import { formatEur } from "@/lib/format";

export default function Amount({ value, className = "", digits = 2, subtle = true, currency = "EUR" }: { value: number; className?: string; digits?: number; subtle?: boolean; currency?: string }) {
  const s = formatEur(value, digits, currency);
  if (!subtle) return <span className={`money tabular-nums ${className}`}>{s}</span>;
  // symbole en fin de chaîne (« € », « $US », « £GB »…), après une espace éventuelle
  const m = s.match(/^(.*?\d)[\s\u00a0\u202f]?([^\d\s\u00a0\u202f−-]+)$/);
  return <span className={`money tabular-nums ${className}`}>{m ? <>{m[1]}<span className="amt-sym">{m[2]}</span></> : s}</span>;
}
