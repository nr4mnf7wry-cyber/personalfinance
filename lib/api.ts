"use client";
// Couche de données côté client : un seul endroit pour appeler l'API, gérer les erreurs et
// partager les réponses entre composants (cache mémoire, requêtes identiques dédoublonnées).
import { useCallback, useEffect, useState } from "react";

const cache = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

/** GET JSON ; `fallback` si la réponse n'est pas OK (jamais d'exception silencieuse côté appelant). */
// Réponse JSON non typée par défaut (comme Response.json)
export async function getJson<T = any>(url: string, fallback?: T): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) { if (fallback !== undefined) return fallback; throw new Error((await r.json().catch(() => null))?.error ?? `Erreur ${r.status}`); }
  return r.json();
}

/** POST / PUT / PATCH / DELETE avec un corps JSON. Renvoie la réponse brute (statut + message). */
export function sendJson(url: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown): Promise<Response> {
  return fetch(url, body === undefined ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

/** Message d'erreur lisible d'une réponse en échec. */
export async function errorOf(r: Response | null, fallback = "Erreur"): Promise<string> {
  return (await r?.json().catch(() => null))?.error ?? fallback;
}

/** Ressource partagée : lue une fois, mise en cache, rechargeable. `url` null = rien à charger. */
export function useResource<T>(url: string | null, fallback: T) {
  const [data, setData] = useState<T>(() => (url && cache.has(url) ? (cache.get(url) as T) : fallback));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(url != null && !cache.has(url));
  const load = useCallback(async (force = false) => {
    if (!url) return;
    if (!force && cache.has(url)) { setData(cache.get(url) as T); setLoading(false); return; }
    let p = inflight.get(url);
    if (!p || force) { p = getJson<T>(url); inflight.set(url, p); }
    try { const v = (await p) as T; cache.set(url, v); setData(v); setError(null); }
    catch (e) { setError((e as Error).message); }
    finally { inflight.delete(url); setLoading(false); }
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: () => load(true) };
}
