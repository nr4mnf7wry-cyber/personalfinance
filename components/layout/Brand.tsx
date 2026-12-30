import { BRAND } from "@/lib/brand";

/** Monogramme : un W dont le dernier trait monte comme une courbe de patrimoine (tracé à l'affichage, une fois). */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="brand-mark shrink-0">
      <path d="M3.5 11 9 23.5 14.5 13 20 23.5 28 6.5" pathLength={1} stroke="rgb(var(--c-accent))" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="28" cy="6.5" r="2.3" fill="rgb(var(--c-accent))" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`brand-word ${className}`}>{BRAND}</span>;
}
