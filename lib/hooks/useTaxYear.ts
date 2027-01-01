"use client";
// Année des pages Impôts : celle de l'adresse, sinon la plus récente dont le barème est publié (lib/tax/params defaultTaxYear).
import { useEffect, useState } from "react";
import { getJson } from "@/lib/api";
import { defaultTaxYear, type TaxParam } from "@/lib/tax/params";

let known: { now: number; year: number } | null = null; // déjà lue : les visites suivantes s'ouvrent sans attendre
/** Année déjà connue dans cette session (préchargement des liens). */
export const knownTaxYear = (): number | null => (known?.now === new Date().getFullYear() ? known.year : null);

/** null : paramètres fiscaux pas encore lus. */
export function useTaxYear(asked: number | null): number | null {
  const [year, setYear] = useState<number | null>(knownTaxYear);
  useEffect(() => {
    if (asked || year != null) return; let on = true; const now = new Date().getFullYear();
    getJson<TaxParam[]>("/api/tax-parameters").then((p) => { known = { now, year: defaultTaxYear(p, now) }; if (on) setYear(known.year); }, () => { if (on) setYear(now); }); // illisibles : la page le dit
    return () => { on = false; };
  }, [asked, year]);
  return asked ?? year;
}
