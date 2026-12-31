"use client";
import { useCallback, useEffect, useState } from "react";
import { setViewMonth } from "@/lib/couple/client";

// Période (année + mois) partagée entre les pages : conservée pendant la session et
// reflétée dans l'adresse (?periode=2026-06) pour pouvoir mettre une vue en favori.
const KEY = "periode";
const now = new Date();

function parse(v: string | null): { year: number; month: number } | null {
  const m = v?.match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]), month = Number(m[2]);
  return month >= 1 && month <= 12 ? { year, month } : null;
}

type Period = { year: number; month: number };
const ymOf = (p: Period) => `${p.year}-${String(p.month).padStart(2, "0")}`;
// Mois affiché, commun à la session : une page remontée (ex. passage dans un mois à deux) s'ouvre directement dessus
let current: Period | null = null;
const remember = (p: Period, show = true) => {
  current = p; const v = ymOf(p);
  try { sessionStorage.setItem(KEY, v); } catch { /* indisponible */ }
  const url = new URL(window.location.href); url.searchParams.set(KEY, v);
  window.history.replaceState(window.history.state, "", url.toString());
  if (show) setViewMonth(v);
};
/** Ouvre un mois depuis une autre partie de la page (menu). */
export const openMonth = (ym: string) => { const p = parse(ym); if (p) remember(p); };

export function usePeriod() {
  const [period, setPeriodState] = useState<Period>(() => current ?? { year: now.getFullYear(), month: now.getMonth() + 1 });

  useEffect(() => {
    let p = parse(new URLSearchParams(window.location.search).get(KEY));
    // période reprise de la session : reflétée dans l'adresse pour rester partageable
    if (!p) { try { p = parse(sessionStorage.getItem(KEY)); } catch { /* indisponible */ } if (p) remember(p, false); }
    if (p) { current = p; setPeriodState(p); }
    // Après les autres effets de ce premier affichage : ils lisent encore les données du compte affiché
    const shown = ymOf(p ?? { year: now.getFullYear(), month: now.getMonth() + 1 }); queueMicrotask(() => setViewMonth(shown));
  }, []);

  const setPeriod = useCallback((year: number, month: number) => { setPeriodState({ year, month }); remember({ year, month }); }, []);

  return { ...period, setPeriod };
}
