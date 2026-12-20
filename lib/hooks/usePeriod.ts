"use client";
import { useCallback, useEffect, useState } from "react";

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

export function usePeriod() {
  const [period, setPeriodState] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });

  useEffect(() => {
    let p = parse(new URLSearchParams(window.location.search).get(KEY));
    if (!p) {
      try { p = parse(sessionStorage.getItem(KEY)); } catch { /* indisponible */ }
      // période reprise de la session : reflétée dans l'adresse pour rester partageable
      if (p) { const u = new URL(window.location.href); u.searchParams.set(KEY, `${p.year}-${String(p.month).padStart(2, "0")}`); window.history.replaceState(window.history.state, "", u.toString()); }
    }
    if (p) setPeriodState(p);
  }, []);

  const setPeriod = useCallback((year: number, month: number) => {
    setPeriodState({ year, month });
    const v = `${year}-${String(month).padStart(2, "0")}`;
    try { sessionStorage.setItem(KEY, v); } catch { /* indisponible */ }
    const url = new URL(window.location.href);
    url.searchParams.set(KEY, v);
    window.history.replaceState(window.history.state, "", url.toString());
  }, []);

  return { ...period, setPeriod };
}
