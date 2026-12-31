"use client";
import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/ui/Toast";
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
  // Lignes de même intitulé que vous gardez séparées (lib/budget/sameName)
  keptApart?: string[];
  goalAllocationMode?: "priority" | "fixed";
  // Kakeibo : 3 questions de fin de mois (désactivé par défaut)
  monthEndReflection?: boolean;
  // Épargne totale hors avoirs bloqués (actions employeur en période de blocage)
  excludeLockedSavings?: boolean;
  // Objectifs : comparaison unique « Nouvelles dates prévues » (ancien calcul → plan) déjà vue (date ISO)
  goalsPlanMigrationSeenAt?: string;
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
/** Annule un patch en échec : chaque clé reprend sa valeur d'avant, sauf si une modification plus récente l'a déjà changée. */
export function rollbackPrefs(current: Preferences, before: Preferences, patch: Preferences): Preferences {
  const out: Record<string, unknown> = { ...current };
  for (const k of Object.keys(patch) as (keyof Preferences)[]) {
    if (current[k] !== patch[k]) continue;
    if (k in before) out[k] = before[k]; else delete out[k];
  }
  return out as Preferences;
}
export function usePreferences() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1); listeners.add(l); ensureLoaded();
    return () => { listeners.delete(l); }; // le magasin reste chargé entre les pages (rechargé seulement après une écriture ailleurs)
  }, []);
  const toast = useToast();
  // Mise à jour optimiste. `patch` peut être calculé à partir des préférences COURANTES (fonction) : deux
  // modifications rapides ne s'écrasent pas. En cas d'échec : valeurs précédentes restaurées + message.
  const update = useCallback(async (patchOrFn: Preferences | ((current: Preferences) => Preferences)) => {
    const patch = typeof patchOrFn === "function" ? patchOrFn(store.prefs) : patchOrFn;
    const before = store.prefs;
    store = { ...store, prefs: { ...store.prefs, ...patch } }; emit();
    const r = await sendJson("/api/preferences", "PATCH", patch).catch(() => null);
    if (r?.ok) return true;
    store = { ...store, prefs: rollbackPrefs(store.prefs, before, patch) }; emit();
    toast("Préférence non enregistrée : la valeur précédente est rétablie.", "error");
    return false;
  }, [toast]);
  return { prefs: store.prefs, ready: store.ready, update };
}
