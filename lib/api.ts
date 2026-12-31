"use client";
// Couche de données côté client : un seul endroit pour appeler l'API, gérer les erreurs et
// partager les réponses entre composants (cache mémoire, requêtes identiques dédoublonnées).

import { lensOf, PREVIEW, previewOn, previewVersion, spaceId, viewIndex } from "@/lib/couple/client";
import { adoptPreview, previewReady } from "@/lib/couple/preview";

/** GET JSON ; `fallback` si la réponse n'est pas OK (jamais d'exception silencieuse côté appelant). */
// Réponse JSON non typée par défaut (comme Response.json)
// Les GET identiques lancés en même temps (plusieurs composants d'une même page) partagent une
// seule requête réseau : aucune donnée n'est gardée au-delà de la réponse, donc jamais de valeur périmée.
const pendingGets = new Map<string, { v: number; p: Promise<{ ok: boolean; status: number; body: unknown }> }>();
let dataVersion = 0;
/** Version des données : augmente à chaque écriture (sendJson) ; sert de clé aux caches de résultats dérivés. */
// Compte à deux : la vue affichée (ensemble ou un prénom) fait partie de la clé — changer de vue ne montre jamais les chiffres d'une autre.
export const getDataVersion = () => dataVersion * 4 + viewIndex(lensOf());
/** Toutes les données sont à relire (le compte à deux vient d'être créé ou séparé). */
export const invalidateData = () => { dataVersion++; };
/** Écritures seules, quelle que soit la vue affichée. */
export const writeVersion = () => dataVersion;
// Page d'aperçu affichée, données de son propre compte demandées (préchargement d'une autre page) : dit explicitement, sinon
// la requête prendrait l'en-tête de la page affichée et les chiffres des deux seraient gardés comme les siens.
/** En-têtes d'une requête vers l'API : vue affichée et espace attendu (rien pour un compte seul). */
const viewHeaders = (view: string | null): Record<string, string> => (view === PREVIEW ? { "x-preview": previewVersion() ?? "1" } : { ...(previewOn() ? { "x-preview": "" } : {}), ...(view ? { "x-view": view } : {}), ...(spaceId() ? { "x-space": spaceId()! } : {}) });
// Toute écriture vers l'API (même par un fetch direct) fait avancer la version : les caches de données
// et de résultats dérivés sont alors relus. La version avance au DÉBUT de l'écriture puis à nouveau à sa FIN :
// une lecture partie pendant l'écriture (état d'avant) n'est jamais tenue pour fraîche ensuite.
// Installé une seule fois, côté navigateur uniquement.
if (typeof window !== "undefined" && !(window as any).__ftWriteHook) {
  (window as any).__ftWriteHook = true;
  const native = window.fetch.bind(window);
  // Fusion ou séparation faite par l'autre membre pendant que la page était ouverte : AppShell relit le compte
  const orig = (input: RequestInfo | URL, init?: RequestInit) => native(input, init).then((r) => { const c = r.headers?.get("x-space-changed"); if (c?.startsWith("apercu:")) adoptPreview(c.slice(7)); else if (c && c !== (spaceId() ?? "-")) window.dispatchEvent(new Event("space-changed")); return r; });
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const m = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const u = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
    // Requête directe (sans getJson) d'un compte à deux : même vue que la page
    if ((spaceId() || lensOf()) && u.startsWith("/api/") && !(input instanceof Request)) { const h = new Headers(init?.headers); for (const [k, v] of Object.entries(viewHeaders(lensOf()))) if (!h.has(k)) h.set(k, v); init = { ...init, headers: h };
      if (h.get("x-preview") === "1" && !u.startsWith("/api/couple")) { const go = init; return previewReady().then(() => { h.set("x-preview", previewVersion() ?? "1"); return orig(input, go); }); } } // aperçu pas encore préparé : la lecture l'attend ; aucune écriture n'y est faite
    if (m !== "GET" && m !== "HEAD" && u.includes("/api/") && !u.includes("/api/prices/refresh") && !u.includes("/api/tax/runs") && !u.includes("/api/couple/apercu") && !u.includes("/api/reviews") && !u.includes("/api/transactions/fx-backfill")) {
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
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
function load(url: string, view: string | null) {
  const id = view ? `${view} ${url}` : url;
  const cur = pendingGets.get(id);
  if (cur && cur.v === dataVersion) return cur.p;
  const v = dataVersion;
  const headers = viewHeaders(view);
  const once = () => (Object.keys(headers).length ? fetch(url, { headers: { ...headers, ...(view === PREVIEW ? {} : { "x-view": view ?? "" }) } }) : fetch(url)).then(async (r) => ({ ok: r.ok, status: r.status, body: await r.json().catch(() => null) }));
  // Une lecture qui échoue côté serveur (5xx : base momentanément saturée, fonction froide…) ou réseau est
  // retentée une fois après une courte pause avant d'être signalée. Les 4xx ne sont jamais retentées.
  const p = once().then((r) => (r.status >= 500 ? wait(600).then(once) : r), () => wait(600).then(once));
  p.then((r) => { if (r.ok && (responses.get(id)?.v ?? -1) <= v) responses.set(id, { v, at: Date.now(), r }); }).catch(() => {});
  const entry = { v, p };
  pendingGets.set(id, entry);
  p.finally(() => { if (pendingGets.get(id) === entry) pendingGets.delete(id); }).catch(() => {});
  return p;
}
/** Erreur de lecture avec le statut HTTP et le code technique (ex. P2024) : affichés en petit pour le diagnostic, jamais de donnée. */
export class ApiError extends Error {
  constructor(message: string, public status: number, public code: string | null, public url?: string) { super(message); }
}
/** Code technique lisible : la limite mensuelle de l'offre de base de données est dite en clair, les autres codes tels quels. */
export const codeLabel = (code?: string | null) => (code === "QUOTA" ? "limite mensuelle de la base atteinte" : code || "inconnu");
/** « /api/debts · 500 · P2024 » — détail technique d'une lecture en échec, sans aucune donnée. */
export function errorDetail(e: unknown): string | null {
  return e instanceof ApiError ? [e.url, String(e.status), e.code && codeLabel(e.code)].filter(Boolean).join(" · ") : null;
}
/** Réponse déjà en mémoire pour le compte affiché, sans requête : une page rouverte est complète dès son premier rendu. */
export function peekJson<T = any>(url: string): T | undefined {
  const view = lensOf(); const c = responses.get(view ? `${view} ${url}` : url);
  return c && c.v === dataVersion && Date.now() - c.at < MAX_AGE ? (c.r.body as T) : undefined;
}
/** `path` : page qui affichera la réponse (préchargement) ; par défaut la page affichée. */
export async function getJson<T = any>(url: string, fallback?: T, path?: string): Promise<T> {
  const view = lensOf(path); const c = responses.get(view ? `${view} ${url}` : url);
  if (c && c.v === dataVersion && Date.now() - c.at < MAX_AGE) {
    if (Date.now() - c.at > FRESH) load(url, view);
    return c.r.body as T;
  }
  try { return finish(await load(url, view), fallback); }
  catch (e) { if (e instanceof ApiError) e.url = url.split("?")[0]; throw e; }
}
function finish<T>(r: { ok: boolean; status: number; body: unknown }, fallback?: T): T {
  if (!r.ok) { if (fallback !== undefined) return fallback; throw new ApiError((r.body as any)?.error ?? `Erreur ${r.status}`, r.status, (r.body as any)?.code ?? null); }
  return r.body as T;
}
/** POST / PUT / PATCH / DELETE avec un corps JSON. Renvoie la réponse brute (statut + message). */
export function sendJson(url: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown): Promise<Response> {
  return fetch(url, body === undefined ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

/** Message d'erreur lisible d'une réponse en échec. */
export async function errorOf(r: Response | null, fallback = "Erreur"): Promise<string> {
  if (!r) return `${fallback} (connexion au serveur impossible)`;
  const b = await r.json().catch(() => null);
  const msg = b?.error ?? fallback;
  // Code technique (ex. P2028) joint au message d'une erreur serveur : c'est lui qui permet le diagnostic
  return r.status >= 500 ? `${msg} · détail : ${b?.code ? codeLabel(b.code) : `statut ${r.status}`}` : msg;
}
