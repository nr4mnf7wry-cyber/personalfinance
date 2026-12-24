// Web Worker : le moteur fiscal (impôt + opportunités) tourne hors du fil principal. Même code, mêmes
// paramètres que sur le fil principal (lib/tax/engine.ts) : seul l'endroit du calcul change.
import { computeTax } from "@/lib/tax/engine";
import { findOpportunities } from "@/lib/tax/opportunities";

self.onmessage = (e: MessageEvent<{ id: number; profile: any; params: any[]; year: number; app: any; today: number }>) => {
  const { id, profile, params, year, app, today } = e.data;
  try {
    const result = computeTax(profile, params, year, app);
    const opportunities = findOpportunities(profile, params, year, app, result, new Date(today));
    (self as any).postMessage({ id, ok: true, result, opportunities });
  } catch (err: any) {
    (self as any).postMessage({ id, ok: false, error: err?.message ?? "Erreur de calcul" });
  }
};
export {};
