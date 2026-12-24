"use client";
// Couche de données côté client : un seul endroit pour appeler l'API, gérer les erreurs et
// partager les réponses entre composants (cache mémoire, requêtes identiques dédoublonnées).
import { useCallback, useEffect, useState } from "react";

const cache = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

/** GET JSON ; `fallback` si la réponse n'est pas OK (jamais d'exception silencieuse côté appelant). */
// Réponse JSON non typée par défaut (comme Response.json)
// Les GET identiques lancés en même temps (plusieurs composants d'une même page) partagent une
// seule requête réseau : aucune donnée n'est gardée au-delà de la réponse, donc jamais de valeur périmée.
const pendingGets = new Map<string, { v: number; p: Promise<{ ok: boolean; status: number; body: unknown }> }>();
let dataVersion = 0;
/** Version des données : augmente à chaque écriture (sendJson) ; sert de clé aux caches de résultats dérivés. */
export const getDataVersion = () => dataVersion;
// Toute écriture vers l'API (même par un fetch direct) fait avancer la version : les caches de données
// et de résultats dérivés sont alors relus. La version avance au DÉBUT de l'écriture puis à nouveau à sa FIN :
// une lecture partie pendant l'écriture (état d'avant) n'est jamais tenue pour fraîche ensuite.
// Installé une seule fois, côté navigateur uniquement.
if (typeof window !== "undefined" && !(window as any).__ftWriteHook) {
  (window as any).__ftWriteHook = true;
  const orig = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const m = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const u = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
    if (m !== "GET" && m !== "HEAD" && u.includes("/api/") && !u.includes("/api/prices/refresh") && !u.includes("/api/tax/runs") && !u.includes("/api/reviews") && !u.includes("/api/transactions/fx-backfill")) {
      dataVersion++;
      return orig(input, init).finally(() => { dataVersion++; });
    }
    return orig(input, init);
  };
}
// Cache des réponses GET (« stale-while-revalidate ») : une donnée déjà chargée est rendue tout de suite à la
// page suivante, sans requête. Clé = adresse + version des données : toute écriture invalide le cache.
// Au-delà de 60 s, la copie est encore servie et une relecture part en arrière-plan (données du foyer, cours…).
const responses = new Map<string, { v: number; at: number; r: { ok: boolean; status: number; body: unknown } }>();
const FRESH = 60_000, MAX_AGE = 10 * 60_000;
// Version capturée AVANT la requête : la réponse est estampillée avec elle (une écriture survenue entre-temps la
// rend aussitôt périmée). Une lecture en cours n'est partagée qu'avec des lecteurs de la même version.
function load(url: string) {
  const cur = pendingGets.get(url);
  if (cur && cur.v === dataVersion) return cur.p;
  const v = dataVersion;
  const p = fetch(url).then(async (r) => ({ ok: r.ok, status: r.status, body: await r.json().catch(() => null) }));
  p.then((r) => { if (r.ok && (responses.get(url)?.v ?? -1) <= v) responses.set(url, { v, at: Date.now(), r }); }).catch(() => {});
  const entry = { v, p };
  pendingGets.set(url, entry);
  p.finally(() => { if (pendingGets.get(url) === entry) pendingGets.delete(url); }).catch(() => {});
  return p;
}
/** Copie en cache d'une réponse (lecture synchrone, pour afficher sans attendre) ; undefined si absente ou périmée. */
export function peekJson<T = any>(url: string): T | undefined {
  const c = responses.get(url);
  return c && c.v === dataVersion && Date.now() - c.at < MAX_AGE && c.r.ok ? (c.r.body as T) : undefined;
}
export async function getJson<T = any>(url: string, fallback?: T): Promise<T> {
  const c = responses.get(url);
  if (c && c.v === dataVersion && Date.now() - c.at < MAX_AGE) {
    if (Date.now() - c.at > FRESH) load(url);
    return c.r.body as T;
  }
  return finish(await load(url), fallback);
}
function finish<T>(r: { ok: boolean; status: number; body: unknown }, fallback?: T): T {
  if (!r.ok) { if (fallback !== undefined) return fallback; throw new Error((r.body as any)?.error ?? `Erreur ${r.status}`); }
  return r.body as T;
}
/** POST / PUT / PATCH / DELETE avec un corps JSON. Renvoie la réponse brute (statut + message). */
export function sendJson(url: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown): Promise<Response> {
  // une écriture rend obsolètes les lectures partagées de la même ressource
  const res = url.split("?")[0].split("/").slice(0, 3).join("/");
  for (const k of Array.from(cache.keys())) if (k.startsWith(res)) cache.delete(k);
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
