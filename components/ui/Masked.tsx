// Texte libre contenant des montants : chaque montant est entouré de .money, pour qu'il soit
// masqué en mode confidentialité (le reste de la phrase reste lisible).
const AMOUNT = /([+−-]?\d[\d\s\u00a0\u202f.,]*\s?(?:k€|M€|€))/g;
export default function Masked({ text }: { text: string }) {
  const parts = text.split(AMOUNT);
  return <>{parts.map((p, i) => (i % 2 === 1 ? <span key={i} className="money tabular-nums">{p}</span> : p))}</>;
}
