"use client";

import { createContext, useContext, useState } from "react";

const BlurContext = createContext<{ blurred: boolean; toggle: () => void }>({
  blurred: false,
  toggle: () => {},
});

export function BlurProvider({ children }: { children: React.ReactNode }) {
  const [blurred, setBlurred] = useState(false);
  return (
    <BlurContext.Provider value={{ blurred, toggle: () => setBlurred((b) => !b) }}>
      <div className={blurred ? "blur-numbers" : ""}>{children}</div>
    </BlurContext.Provider>
  );
}

export function useBlur() {
  return useContext(BlurContext);
}

export function BlurToggleButton() {
  const { blurred, toggle } = useBlur();
  const label = blurred ? "Afficher les chiffres" : "Flouter les chiffres";
  return (
    <button
      onClick={toggle}
      aria-pressed={blurred}
      aria-label={label}
      title={label}
      className="w-9 h-9 rounded-lg border border-gray-300 hover:bg-gray-50 flex items-center justify-center text-gray-600"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        {blurred && <path d="M3 3l18 18" />}
      </svg>
    </button>
  );
}

// Wrapper à utiliser autour de tout montant affiché à l'écran
export function Money({ value, className = "", digits = 2 }: { value: number; className?: string; digits?: number }) {
  const formatted = new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  return <span className={`money ${className}`}>{formatted}</span>;
}
