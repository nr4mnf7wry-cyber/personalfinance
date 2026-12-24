"use client";
// Apparence : clair (par défaut), sombre, ou comme l'appareil. Préférence d'affichage de cet appareil (localStorage),
// appliquée avant le premier affichage par le script de app/layout.tsx (pas de flash), jetons dans lib/tokens.ts.
import { useCallback, useEffect, useState } from "react";

export type ThemeMode = "light" | "dark" | "system";
const KEY = "theme";
const media = () => window.matchMedia("(prefers-color-scheme: dark)");
export function applyTheme(mode: ThemeMode) {
  const dark = mode === "dark" || (mode === "system" && media().matches);
  if (dark) document.documentElement.setAttribute("data-theme", "dark"); else document.documentElement.removeAttribute("data-theme");
}

export function useThemeMode(): [ThemeMode, (m: ThemeMode) => void] {
  const [mode, setMode] = useState<ThemeMode>("light");
  useEffect(() => { try { const t = localStorage.getItem(KEY) as ThemeMode | null; if (t === "dark" || t === "system") setMode(t); } catch { /* indisponible */ } }, []);
  useEffect(() => {
    if (mode !== "system") return;
    const m = media(); const on = () => applyTheme("system"); m.addEventListener("change", on); return () => m.removeEventListener("change", on);
  }, [mode]);
  const set = useCallback((m: ThemeMode) => { setMode(m); try { localStorage.setItem(KEY, m); } catch { /* indisponible */ } applyTheme(m); }, []);
  return [mode, set];
}
