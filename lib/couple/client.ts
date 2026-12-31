"use client";
// Compte à deux côté navigateur : membres, et vue choisie (les deux ensemble par défaut, ou un prénom).
// La vue part avec chaque requête (en-tête x-view) : le serveur renvoie les chiffres de cette vue, les pages n'ont rien à
// recalculer. Saisie et réglages : toujours les deux. Impôts : la personne connectée, tant que les deux n'ont pas donné leur accord.
import { useSyncExternalStore } from "react";
import type { Member, Owner } from "@/lib/couple/names";

export type CoupleInfo = { me: string; members: Member[]; spaceId: string; /** premier mois commun (AAAA-MM) */ from: string | null; /** impôts à deux : accords donnés, calcul retenu (null = la loi) */ tax?: TaxSharingView | null };
export type TaxSharingView = { agreed: string[]; mode: "joint" | "separate" | null };
/** Pas encore à deux : proposition reçue, envoyée, ou fusion confirmée pour plus tard. */
export type Pending = { kind: "invited" | "waiting" | "scheduled"; name: string | null; from: string | null; /** fusion prévue : de quoi afficher l'aperçu */ me?: string; members?: Member[]; /** aperçu déjà prêt sur le serveur : sa version */ preview?: string | null };
/** `lens` : aperçu d'une fusion prévue. null = les mois à deux seulement ; « both » = demandé partout ; « own » = rester dans son compte. */
type State = { couple: CoupleInfo | null; view: string | null; pending: Pending | null; lens: "own" | "both" | null };
const KEY = "compte-a-deux", VIEW = "compte-a-deux-vue", WAIT = "compte-a-deux-attente", LENS = "compte-a-deux-apercu";
const read = <T,>(s: () => Storage, k: string): T | null => { try { return JSON.parse(s().getItem(k) ?? "null") as T | null; } catch { return null; } };
const write = (s: () => Storage, k: string, v: unknown) => { try { if (v == null) s().removeItem(k); else s().setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

const SERVER: State = { couple: null, view: null, pending: null, lens: null };
let state: State = SERVER;
if (typeof window !== "undefined") {
  const couple = read<CoupleInfo>(() => localStorage, KEY); const view = read<string>(() => sessionStorage, VIEW);
  state = { couple, view: couple?.members.some((m) => m.id === view) ? view : null, pending: couple ? null : read<Pending>(() => localStorage, WAIT), lens: read<State["lens"]>(() => sessionStorage, LENS) };
}
let path = typeof window === "undefined" ? "/" : window.location?.pathname ?? "/";
const subs = new Set<() => void>();
const set = (s: State) => { state = s; subs.forEach((f) => f()); };
/** Page affichée (AppShell, avant le rendu du contenu) : la Saisie et la Fiscalité ont leur propre vue. */
export const setViewPath = (p: string) => { path = p; };

// ---------- Fusion prévue plus tard : les mois à deux se voient déjà (lecture seule, lib/server/couplePreview) ----------
export const PREVIEW = "apercu";
/** Mois affiché (AAAA-MM), donné par lib/hooks/usePeriod ; au premier affichage, celui que la page va ouvrir : le bon compte est lu d'emblée. */
let month: string | null = typeof window === "undefined" ? null : firstMonth();
function firstMonth(): string | null {
  const ok = (v: string | null | undefined) => (v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null);
  try { return ok(new URLSearchParams(window.location?.search).get("periode")) ?? ok(sessionStorage.getItem("periode")); } catch { return null; }
}
export const isMonthPage = (p: string) => /^\/(input|plan)\/?$/.test(p);
/** Pages qui ne montrent pas un mois, mais ce que sera le compte à deux. */
const isWholePage = (p: string) => /^\/(patrimoine(?!\/fiscalite)|plan\/(annuel|projection))/.test(p);
const planned = () => { const p = state.pending; return !state.couple && p?.kind === "scheduled" && p.from && p.me && p.members?.length === 2 ? { from: p.from, me: p.me, members: p.members } : null; };
let info: { of: Pending; couple: CoupleInfo } | null = null; // même objet d'un rendu à l'autre
function previewInfo(): CoupleInfo | null { const p = planned(); if (!p) return null; if (info?.of !== state.pending) info = { of: state.pending!, couple: { ...p, spaceId: PREVIEW, tax: null } }; return info.couple; }
/** La page montre l'aperçu : un mois à partir du premier mois commun, ou une page d'ensemble si on l'a demandé. */
export function previewOn(p: string = path): boolean {
  const c = planned(); if (!c || state.lens === "own") return false;
  return isMonthPage(p) ? month != null && month >= c.from : state.lens === "both" && isWholePage(p);
}
export const canPreview = (p: string) => isMonthPage(p) || isWholePage(p);
/** Version de l'aperçu montré (null : pas encore préparé). Part avec chaque requête : le serveur dit si elle n'est plus la bonne. */
export const previewVersion = () => (planned() ? state.pending?.preview ?? null : null);
export function setPreviewVersion(v: string | null) { if (!state.pending || (state.pending.preview ?? null) === v) return; const pending = { ...state.pending, preview: v }; write(() => localStorage, WAIT, pending); set({ ...state, pending }); }
/** Mois affiché ; passer dans un mois à deux (ou en sortir) change de compte affiché. */
export function setViewMonth(ym: string) { const before = previewOn(); month = ym; if (previewOn() !== before) set({ ...state }); }
export function chooseLens(l: State["lens"]) { write(() => sessionStorage, LENS, l); set({ ...state, lens: l }); }
/** Ce que montre la page, pour les caches et les en-têtes : l'aperçu, un membre, ou null. */
export const lensOf = (p: string = path): string | null => (previewOn(p) ? PREVIEW : activeView(p));

export type Scope = "choice" | "both" | "me";
/** Les deux ont accepté de montrer leur fiche d'impôt à l'autre. */
export const taxShared = () => (state.couple?.tax?.agreed.length ?? 0) === 2;
export const scopeOf = (p: string): Scope => /^\/patrimoine\/fiscalite/.test(p) ? (taxShared() ? "choice" : "me") : /^\/parametres\/(profil-fiscal|fiscalite)/.test(p) ? "me" : /^\/(input|parametres|aide|admin)/.test(p) ? "both" : "choice";
/** Membre dont les chiffres sont affichés sur une page (null = les deux ensemble, ou compte seul). */
export function activeView(p: string = path): string | null {
  if (!state.couple) return null;
  const s = scopeOf(p); return s === "me" ? state.couple.me : s === "both" ? null : state.view;
}
export const viewIndex = (v: string | null) => (v == null ? 0 : v === PREVIEW ? 3 : 1 + (state.couple?.members.findIndex((m) => m.id === v) ?? 0));
export const spaceId = () => state.couple?.spaceId ?? null;
/** Compte dont la page montre les données : le sien (""), le compte à deux, ou son aperçu. */
export const accountKey = () => (previewOn() ? PREVIEW : spaceId() ?? "");

type Answer = { me: string; members: Member[] | null; spaceId: string | null; from?: string | null; tax?: TaxSharingView | null;
  household?: { people: Member[]; requestedBy: string | null; from: string | null; confirmed: boolean; preview?: string | null } | null };
export function pendingOf(info: Answer): Pending | null {
  const h = info.household; if (info.members || !h?.requestedBy) return null;
  const name = h.people.find((p) => p.id !== info.me)?.name ?? null;
  return { kind: h.confirmed ? "scheduled" : h.requestedBy === info.me ? "waiting" : "invited", name, from: h.from, ...(h.confirmed ? { me: info.me, members: h.people, preview: h.preview ?? null } : {}) };
}
/** Réponse de /api/couple : retenue sur cet appareil pour que la bonne vue parte dès la première requête. */
export function applyCouple(info: Answer): boolean {
  const next = info.members && info.spaceId ? { me: info.me, members: info.members, spaceId: info.spaceId, from: info.from ?? null, tax: info.tax ?? null } : null;
  const read = pendingOf(info); const mine = state.pending?.preview;
  const pending = read?.preview && mine ? { ...read, preview: mine } : read; // la page montre déjà un aperçu : lui seul en change (lib/couple/preview)
  const same = JSON.stringify(next) === JSON.stringify(state.couple);
  if (same && JSON.stringify(pending) === JSON.stringify(state.pending)) return false;
  const lens = pending?.kind === "scheduled" ? state.lens : null; if (!lens) write(() => sessionStorage, LENS, null);
  write(() => localStorage, WAIT, pending); if (same) { set({ ...state, pending, lens }); return false; }
  write(() => localStorage, KEY, next); if (!next) write(() => sessionStorage, VIEW, null);
  set({ couple: next, view: next?.members.some((m) => m.id === state.view) ? state.view : null, pending, lens });
  return true;
}
/** Accord ou calcul modifié ici : appliqué tout de suite, sans attendre la prochaine lecture du compte. */
export function setTaxSharing(tax: TaxSharingView) { if (!state.couple) return; const couple = { ...state.couple, tax }; write(() => localStorage, KEY, couple); set({ ...state, couple }); }
export function chooseView(v: string | null) { write(() => sessionStorage, VIEW, v); set({ ...state, view: v }); }
/** Déconnexion : rien du compte à deux ne reste sur l'appareil. */
export const forgetCouple = () => { write(() => localStorage, KEY, null); write(() => localStorage, WAIT, null); write(() => sessionStorage, VIEW, null); write(() => sessionStorage, LENS, null); state = SERVER; };

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useCouple() {
  const s = useSyncExternalStore(subscribe, () => state, () => SERVER);
  const preview = s !== SERVER && previewOn(); const couple = preview ? previewInfo() : s.couple;
  const members = couple?.members ?? null; const view = preview ? null : s.view;
  return { couple, members, me: couple?.me ?? null, view, /** consultation : vue d'un prénom, ou aperçu */ locked: !!view || preview, preview, from: couple?.from ?? null, tax: s.couple?.tax ?? null, pending: s.pending, nameOf: (id: Owner | undefined) => (id == null ? "À deux" : members?.find((m) => m.id === id)?.name ?? null) };
}
