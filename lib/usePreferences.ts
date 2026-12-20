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
  // Actions de l'employeur
  includeUnvested?: boolean;            // compter les lots non acquis dans le patrimoine net (désactivé par défaut)
  employerPlans?: EmployerPlan[];
  // Analyse : seuils « Sain / À surveiller » des ratios (remplacent les valeurs par défaut documentées)
  ratioThresholds?: Record<string, { good: number; warning: number }>;
  // Récurrents : catégories marquées « non récurrentes » par l'utilisateur
  nonRecurring?: string[];
  // Nettoyage des noms de catégories proposé une seule fois
  categoryCleanupDismissed?: boolean;
};

export type EmployerPlan = {
  id: string; name: string; employer: string; administrator?: string; contact?: string;
  nextWindow?: string;        // prochaine fenêtre de souscription (AAAA-MM-JJ)
  matchingRatioPct?: number;  // ratio de matching annoncé (pour la simulation)
  notes?: string;             // règles de vesting / perte en cas de départ ou de décès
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
