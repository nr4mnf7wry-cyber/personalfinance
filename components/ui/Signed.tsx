// Variation signée : « +1 150 € », « −230 € ». Le signe porte le sens ; la couleur l'appuie.
import Amount from "@/components/ui/Amount";

export default function Signed({ value, digits = 0, neutral, className = "" }: { value: number; digits?: number; neutral?: boolean; className?: string }) {
  const flat = Math.abs(value) < 0.5 * Math.pow(10, -digits);
  const tone = neutral || flat ? "" : value > 0 ? "text-positive" : "text-negative";
  return <span className={`tabular-nums whitespace-nowrap ${tone} ${className}`}>{flat ? "" : value > 0 ? "+" : "−"}<Amount value={Math.abs(value)} digits={digits} /></span>;
}
