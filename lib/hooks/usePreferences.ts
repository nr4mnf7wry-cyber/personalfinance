"use client";
import { useCallback, useEffect, useState } from "react";
import { getJson, sendJson } from "@/lib/api";

export type Preferences = {
  assumptions?: import("@/lib/plan/assumptions").StoredAssumptions;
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
  // Flux : catégories « projet » que vous avez refusé de transformer en projet
  dismissedProjectSuggestions?: string[];
  goalAllocationMode?: "priority" | "fixed";
  // Kakeibo : 3 questions de fin de mois (désactivé par défaut)
  monthEndReflection?: boolean;
  // Épargne totale hors avoirs bloqués (actions employeur en période de blocage)
  excludeLockedSavings?: boolean;
};

export type EmployerPlan = {
  id: string; name: string; employer: string; administrator?: string; contact?: string;
  nextWindow?: string;        // prochaine fenêtre de souscription (AAAA-MM-JJ)
  matchingRatioPct?: number;  // ratio de matching annoncé (pour la simulation)
  notes?: string;             // règles de vesting / perte en cas de départ ou de décès
};

// Préférences d'interface enregistrées côté serveur (suivent l'utilisateur sur tous ses appareils).
// Un seul magasin partagé par onglet : tous les composants lisent la même copie (une requête par page,
// et une modification est vue partout sans rechargement).
let store: { prefs: Preferences; ready: boolean } = { prefs: {}, ready: false };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
function ensureLoaded() {
  if (!loading) loading = getJson("/api/preferences", {}).catch(() => ({})).then((p) => { store = { prefs: p ?? {}, ready: true }; emit(); });
  return loading;
}
export function usePreferences() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1); listeners.add(l); ensureLoaded();
    return () => { listeners.delete(l); }; // le magasin reste chargé entre les pages (rechargé seulement après une écriture ailleurs)
  }, []);
  const update = useCallback(async (patch: Preferences) => {
    store = { ...store, prefs: { ...store.prefs, ...patch } }; emit();
    await sendJson("/api/preferences", "PATCH", patch).catch(() => {});
  }, []);
  return { prefs: store.prefs, ready: store.ready, update };
}
