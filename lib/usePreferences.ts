"use client";
import { useCallback, useEffect, useState } from "react";

export type Preferences = {
  dashboard?: { id: string; visible: boolean }[];
  onboardingDismissed?: boolean;
  targetAllocation?: Record<string, number>;
  concentrationThreshold?: number;
  staleDays?: { live: number; daily: number; manual: number };
  pensionRegime?: Record<string, "30" | "25">;
  insightRules?: Record<string, { enabled?: boolean; threshold?: number; months?: number; days?: number }>;
  lastSimulation?: { at: string; goals: { name: string; probability: number }[] };
};

// Préférences d'interface enregistrées côté serveur (suivent l'utilisateur sur tous ses appareils).
export function usePreferences() {
  const [prefs, setPrefs] = useState<Preferences>({});
  const [ready, setReady] = useState(false);
  useEffect(() => {
    fetch("/api/preferences").then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((p) => { setPrefs(p ?? {}); setReady(true); });
  }, []);
  const update = useCallback(async (patch: Preferences) => {
    setPrefs((p) => ({ ...p, ...patch }));
    await fetch("/api/preferences", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) }).catch(() => {});
  }, []);
  return { prefs, ready, update };
}
