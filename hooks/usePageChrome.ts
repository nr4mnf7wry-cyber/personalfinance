"use client";
// Titre de page et indicateur principal affichés en version compacte dans la barre supérieure
// quand l'en-tête se condense au défilement.
import { useEffect, useSyncExternalStore } from "react";

type Chrome = { title: string | null; kpiLabel: string | null; kpiValue: number | null };
let state: Chrome = { title: null, kpiLabel: null, kpiValue: null };
const subs = new Set<() => void>();
const set = (p: Partial<Chrome>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

export const usePageChrome = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);
export function useRegisterTitle(title: string) { useEffect(() => { set({ title }); return () => set({ title: null }); }, [title]); }
export function useRegisterKpi(label: string, value: number | null, enabled: boolean) {
  useEffect(() => { if (!enabled) return; set({ kpiLabel: label, kpiValue: value }); return () => set({ kpiLabel: null, kpiValue: null }); }, [label, value, enabled]);
}
