"use client";
import { useSyncExternalStore } from "react";
import type { ValuationBasis } from "@/lib/finance/metrics";

// Base de valorisation du patrimoine net, choisie explicitement par l'utilisateur.
// Par défaut : prix d'achat (méthode historique de l'application).
const KEY = "valuationBasis";
const listeners = new Set<() => void>();
function read(): ValuationBasis {
  try { return localStorage.getItem(KEY) === "market" ? "market" : "cost"; } catch { return "cost"; }
}
export function setValuationBasis(b: ValuationBasis) {
  try { localStorage.setItem(KEY, b); } catch { /* indisponible */ }
  listeners.forEach((l) => l());
}
export function useValuationBasis(): ValuationBasis {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    read,
    () => "cost"
  );
}
