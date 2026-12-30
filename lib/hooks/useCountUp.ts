"use client";
// Chiffre principal animé : 0 → valeur à l'affichage, puis ancienne → nouvelle valeur. La valeur finale est toujours la
// valeur exacte. Désactivé avec « Réduire les animations » et pour le rendu serveur (valeur exacte directement).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { reducedMotion } from "@/lib/hooks/useReveal";

const useIsoLayout = typeof window === "undefined" ? useEffect : useLayoutEffect;
export const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 4);

export function useCountUp(value: number, ms = 800): number {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useIsoLayout(() => {
    if (reducedMotion() || !Number.isFinite(value)) { from.current = value; setShown(value); return; }
    const start = from.current; if (start === value) { setShown(value); return; }
    const t0 = performance.now(); let raf = 0;
    setShown(start);
    const step = (t: number) => {
      const k = easeOut((t - t0) / ms); const v = k >= 1 ? value : start + (value - start) * k;
      from.current = v; setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    // onglet en arrière-plan : requestAnimationFrame suspendu, la valeur exacte est tout de même posée
    const end = setTimeout(() => { cancelAnimationFrame(raf); from.current = value; setShown(value); }, ms + 80);
    return () => { cancelAnimationFrame(raf); clearTimeout(end); };
  }, [value, ms]);
  return shown;
}
