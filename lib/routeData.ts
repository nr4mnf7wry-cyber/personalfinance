"use client";
// Données à précharger pour une page, au survol / focus / toucher de son lien : quand la page s'ouvre, ses requêtes
// sont déjà en cours ou en cache (même cache que getJson, invalidé par toute écriture). Lecture seule.
import { getJson } from "@/lib/api";
import { previewOn } from "@/lib/couple/client";
import { previewReady } from "@/lib/couple/preview";

const WEALTH = ["/api/entries", "/api/balances", "/api/investments", "/api/private-investments", "/api/debts", "/api/categories"];
function urlsFor(path: string): string[] {
  const y = new Date().getFullYear();
  if (path.startsWith("/patrimoine/fiscalite")) return [...WEALTH, "/api/interest", `/api/tax/profile?annee=${y}`, `/api/tax/runs?annee=${y}`, `/api/tax/opportunities?annee=${y}`, `/api/salary?annee=${y}`];
  if (path.startsWith("/plan/annuel") || path.startsWith("/plan/projection")) return [...WEALTH, "/api/fixed-costs", "/api/goals", `/api/fplan/settings?planYear=${y + 1}`, `/api/fplan/drivers?planYear=${y + 1}`, "/api/fplan/events", "/api/fplan/versions"];
  if (path.startsWith("/patrimoine") || path.startsWith("/dashboard") || path.startsWith("/plan")) return WEALTH;
  return [];
}
export function preloadRouteData(path: string) {
  if (previewOn(path) && !previewReady()) return; // aperçu pas encore préparé : la page le fera
  for (const u of urlsFor(path)) getJson(u, undefined, path).catch(() => {});
}
