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
  const save = useCallback((patch: StoredAssumptions) => update({ assumptions: { ...(prefs.assumptions ?? {}), ...patch, updatedAt: new Date().toISOString() } }), [prefs.assumptions, update]);
  const reset = useCallback((keys: (keyof StoredAssumptions)[]) => { const n: any = { ...(prefs.assumptions ?? {}) }; for (const k of keys) delete n[k]; return update({ assumptions: { ...n, updatedAt: new Date().toISOString() } }); }, [prefs.assumptions, update]);
  return { ...a, save, reset, ready, stored: prefs.assumptions ?? {} };
}
export function useAssumptions() { return useAssumptionsFrom(useWealthSnapshot()); }
export type AssumptionsCtx = ReturnType<typeof useAssumptions>;
