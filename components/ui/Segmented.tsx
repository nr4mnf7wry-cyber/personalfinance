"use client";

import clsx from "clsx";
import { useLayoutEffect, useRef, useState } from "react";

// Contrôle segmenté (onglets d'une page) : l'indicateur actif glisse vers l'onglet choisi.
export default function Segmented<T extends string>({ items, value, onChange, label }: {
  items: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void; label: string;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [ind, setInd] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const el = refs.current[value];
    if (el) setInd({ x: el.offsetLeft, w: el.offsetWidth });
  }, [value, items]);
  return (
    <div className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto no-scrollbar">
      <div role="tablist" aria-label={label} className="relative inline-flex gap-0.5 rounded-lg bg-gray-100 p-1 min-w-max">
        {ind && <span aria-hidden="true" className="seg-indicator" style={{ width: ind.w, transform: `translateX(${ind.x}px)` }} />}
        {items.map((t) => (
          <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
            className={clsx("relative z-[1] text-small px-3 py-1.5 rounded-md whitespace-nowrap", value === t.id ? "text-ink font-medium" : "text-muted hover:text-ink")}>
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}
