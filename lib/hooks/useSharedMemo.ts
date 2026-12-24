"use client";
// Résultat dérivé partagé entre pages : recalculé seulement si ses entrées changent (mêmes objets = mêmes données).
// Les données chargées sont partagées par référence (cache par version des données), donc naviguer d'une page à
// l'autre ne relance aucun calcul ; une écriture produit de nouveaux objets et donc un recalcul.
import { useMemo } from "react";

const store = new Map<string, { deps: readonly unknown[]; value: unknown }>();
export function sharedMemo<T>(key: string, fn: () => T, deps: readonly unknown[]): T {
  const c = store.get(key);
  if (c && c.deps.length === deps.length && c.deps.every((d, i) => Object.is(d, deps[i]))) return c.value as T;
  const value = fn(); store.set(key, { deps, value }); return value;
}
export function useSharedMemo<T>(key: string, fn: () => T, deps: readonly unknown[]): T {
  return useMemo(() => sharedMemo(key, fn, deps), deps); // eslint-disable-line react-hooks/exhaustive-deps
}
