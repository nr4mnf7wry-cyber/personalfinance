"use client";
// Hypothèses du Plan : un seul jeu, enregistré dans vos préférences, lu par Objectifs, Projection et la Vue d'ensemble.
import { useCallback, useMemo } from "react";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { averageRealSavings, effectiveAssumptions, type StoredAssumptions } from "@/lib/plan/assumptions";

export function useAssumptionsFrom(s: ReturnType<typeof useWealthSnapshot>) {
  const { prefs, update, ready } = usePreferences();
  const savings = useMemo(() => averageRealSavings(s.monthTotals as any[], new Date()), [s.monthTotals]);
  const a = useMemo(() => effectiveAssumptions(prefs.assumptions, { savings }), [prefs.assumptions, savings]);
  // Fusion avec les hypothèses COURANTES du magasin (pas celles du dernier rendu) : deux modifications rapides ne s'écrasent pas
  const save = useCallback((patch: StoredAssumptions) => update((cur) => ({ assumptions: { ...(cur.assumptions ?? {}), ...patch, updatedAt: new Date().toISOString() } })), [update]);
  const reset = useCallback((keys: (keyof StoredAssumptions)[]) => update((cur) => { const n: any = { ...(cur.assumptions ?? {}) }; for (const k of keys) delete n[k]; return { assumptions: { ...n, updatedAt: new Date().toISOString() } }; }), [update]);
  return { ...a, save, reset, ready, stored: prefs.assumptions ?? {} };
}
export function useAssumptions() { return useAssumptionsFrom(useWealthSnapshot()); }
export type AssumptionsCtx = ReturnType<typeof useAssumptions>;
