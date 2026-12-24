"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const BlurContext = createContext<{ blurred: boolean; toggle: () => void }>({
  blurred: false,
  toggle: () => {},
});

// Mode confidentialité : conservé d'une page à l'autre (session) et visible dans l'adresse (?prive=1).
const KEY = "prive";
function reflect(on: boolean) {
  const u = new URL(window.location.href);
  if (on) u.searchParams.set(KEY, "1"); else u.searchParams.delete(KEY);
  if (u.toString() !== window.location.href) window.history.replaceState(window.history.state, "", u.toString());
}

export function BlurProvider({ children }: { children: React.ReactNode }) {
  const [blurred, setBlurred] = useState(false);
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get(KEY);
    let on = fromUrl === "1";
    if (fromUrl == null) { try { on = sessionStorage.getItem(KEY) === "1"; } catch { /* indisponible */ } }
    setBlurred(on);
    if (on) reflect(true);
  }, []);
  // Le cadre reste monté d'une page à l'autre : on remet l'indication dans la nouvelle adresse
  const path = usePathname();
  useEffect(() => { if (blurred) reflect(true); }, [path, blurred]);
  // Classe posée sur <html> : couvre aussi les panneaux rendus hors de la page (portails)
  useEffect(() => { document.documentElement.classList.toggle("blur-numbers", blurred); }, [blurred]);
  const toggle = useCallback(() => setBlurred((b) => {
    const n = !b;
    try { sessionStorage.setItem(KEY, n ? "1" : "0"); } catch { /* indisponible */ }
    reflect(n);
    return n;
  }), []);
  const value = useMemo(() => ({ blurred, toggle }), [blurred, toggle]);
  return (
    // Une seule classe, sur <html> (voir ci-dessus) : pas de seconde enveloppe à recalculer à chaque bascule
    <BlurContext.Provider value={value}>{children}</BlurContext.Provider>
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
