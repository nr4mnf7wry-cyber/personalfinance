"use client";
import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "@/lib/hooks/useReveal";
import { motion } from "@/lib/tokens";

/** Valeur affichée qui glisse vers la nouvelle (indicateur principal uniquement), jamais au premier affichage. */
export function useTween(value: number | null): { shown: number | null; changed: boolean } {
  const [shown, setShown] = useState(value);
  const [changed, setChanged] = useState(false);
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current; prev.current = value;
    if (value == null || from == null || from === value || reducedMotion()) { setShown(value); return; }
    const ms = parseInt(motion.number, 10); const t0 = performance.now(); let raf = 0;
    setChanged(true);
    const step = (t: number) => {
      const k = Math.min((t - t0) / ms, 1); const e = 1 - Math.pow(1 - k, 3);
      setShown(from + (value - from) * e);
      if (k < 1) raf = requestAnimationFrame(step); else { setShown(value); setChanged(false); }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return { shown, changed };
}
