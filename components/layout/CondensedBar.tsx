"use client";

import Amount from "@/components/ui/Amount";
import { usePageChrome } from "@/lib/hooks/usePageChrome";

// Barre compacte sous l'en-tête collant : titre de la page et indicateur principal,
// visibles quand le titre de la page sort de l'écran. Positionnée en absolu : aucun décalage de mise en page.
export default function CondensedBar() {
  const { title, kpiLabel, kpiValue } = usePageChrome();
  if (!title) return null;
  return (
    <div aria-hidden="true" className="condensed-title glass-strong pointer-events-none absolute left-0 right-0 top-full border-b border-line overflow-hidden">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-10 flex items-center justify-between gap-3 text-small">
        <span className="font-semibold text-ink truncate">{title}</span>
        {kpiLabel && kpiValue != null && <span className="text-muted truncate min-w-0">{kpiLabel} <strong className="text-ink tabular-nums"><Amount value={kpiValue} digits={0} /></strong></span>}
      </div>
    </div>
  );
}
