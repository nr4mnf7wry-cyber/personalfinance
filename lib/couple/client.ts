"use client";
// Compte à deux côté navigateur : membres, et vue choisie (les deux ensemble par défaut, ou un prénom).
// La vue part avec chaque requête (en-tête x-view) : le serveur renvoie les chiffres de cette vue, les pages n'ont rien à
// recalculer. Saisie et réglages : toujours les deux. Fiscalité : toujours la personne connectée.
import { useSyncExternalStore } from "react";
import type { Member, Owner } from "@/lib/couple/names";

export type CoupleInfo = { me: string; members: Member[]; spaceId: string; /** premier mois commun (AAAA-MM) */ from: string | null };
type State = { couple: CoupleInfo | null; view: string | null };
const KEY = "compte-a-deux", VIEW = "compte-a-deux-vue";
const read = <T,>(s: () => Storage, k: string): T | null => { try { return JSON.parse(s().getItem(k) ?? "null") as T | null; } catch { return null; } };
const write = (s: () => Storage, k: string, v: unknown) => { try { if (v == null) s().removeItem(k); else s().setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

const SERVER: State = { couple: null, view: null };
let state: State = SERVER;
if (typeof window !== "undefined") {
  const couple = read<CoupleInfo>(() => localStorage, KEY); const view = read<string>(() => sessionStorage, VIEW);
  state = { couple, view: couple?.members.some((m) => m.id === view) ? view : null };
}
let path = typeof window === "undefined" ? "/" : window.location?.pathname ?? "/";
const subs = new Set<() => void>();
const set = (s: State) => { state = s; subs.forEach((f) => f()); };
/** Page affichée (AppShell, avant le rendu du contenu) : la Saisie et la Fiscalité ont leur propre vue. */
export const setViewPath = (p: string) => { path = p; };

export type Scope = "choice" | "both" | "me";
export const scopeOf = (p: string): Scope => /^\/(patrimoine\/fiscalite|parametres\/(profil-fiscal|fiscalite))/.test(p) ? "me" : /^\/(input|parametres|aide|admin)/.test(p) ? "both" : "choice";
/** Membre dont les chiffres sont affichés sur une page (null = les deux ensemble, ou compte seul). */
export function activeView(p: string = path): string | null {
  if (!state.couple) return null;
  const s = scopeOf(p); return s === "me" ? state.couple.me : s === "both" ? null : state.view;
}
export const viewIndex = (v: string | null) => (v == null ? 0 : 1 + (state.couple?.members.findIndex((m) => m.id === v) ?? 0));
export const spaceId = () => state.couple?.spaceId ?? null;

/** Réponse de /api/couple : retenue sur cet appareil pour que la bonne vue parte dès la première requête. */
export function applyCouple(info: { me: string; members: Member[] | null; spaceId: string | null; from?: string | null }): boolean {
  const next = info.members && info.spaceId ? { me: info.me, members: info.members, spaceId: info.spaceId, from: info.from ?? null } : null;
  if (JSON.stringify(next) === JSON.stringify(state.couple)) return false;
  write(() => localStorage, KEY, next); if (!next) write(() => sessionStorage, VIEW, null);
  set({ couple: next, view: next?.members.some((m) => m.id === state.view) ? state.view : null });
  return true;
}
export function chooseView(v: string | null) { write(() => sessionStorage, VIEW, v); set({ ...state, view: v }); }
/** Déconnexion : rien du compte à deux ne reste sur l'appareil. */
export const forgetCouple = () => { write(() => localStorage, KEY, null); write(() => sessionStorage, VIEW, null); state = SERVER; };

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useCouple() {
  const s = useSyncExternalStore(subscribe, () => state, () => SERVER);
  const members = s.couple?.members ?? null;
  return { couple: s.couple, members, me: s.couple?.me ?? null, view: s.view, from: s.couple?.from ?? null, nameOf: (id: Owner | undefined) => (id == null ? "À deux" : members?.find((m) => m.id === id)?.name ?? null) };
}
