"use client";
import { useEffect, useState } from "react";

// Réglage « Réduire les animations » : préférence de cet appareil (en plus du réglage système).
const KEY = "reduire-animations";
const apply = (on: boolean) => document.documentElement.classList.toggle("reduce-motion", on);
const read = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

/** À monter une fois (Providers) : applique la préférence enregistrée au chargement. */
export function useApplyReduceMotion() { useEffect(() => { apply(read()); }, []); }

export function useReduceMotion(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(read()); }, []);
  const set = (v: boolean) => { setOn(v); apply(v); try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* stockage indisponible */ } };
  return [on, set];
}
