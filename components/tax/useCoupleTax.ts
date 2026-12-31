"use client";
// Impôts à deux : les deux fiches (seulement avec l'accord des deux, /api/tax/couple), calculées ensemble et séparément
// (lib/tax/couple). Lecture seule : chacun remplit son propre profil.
import { useCallback, useEffect, useMemo, useState } from "react";
import { getJson, sendJson } from "@/lib/api";
import { setTaxSharing, useCouple } from "@/lib/couple/client";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { completeTax, coupleTax, type TaxMode, type TaxShare } from "@/lib/tax/couple";
import { sideOf } from "@/lib/tax/coupleSide";
import { hashInputs } from "@/lib/tax/engine";
import { findOpportunities, rankOpportunities, type Opportunity } from "@/lib/tax/opportunities";

const sent = new Map<number, string>();
export function useCoupleTax(year: number) {
  const s = useWealthSnapshot(); const { members, me, view, tax, from } = useCouple();
  const [shares, setShares] = useState<TaxShare[] | null>(null); const [error, setError] = useState<string | null>(null); const [states, setStates] = useState<Record<string, string>>({});
  const load = useCallback(() => { setError(null); setShares(null); getJson<{ shares: TaxShare[] }>(`/api/tax/couple?annee=${year}`).then((d) => setShares(d.shares)).catch((e: Error) => setError(e.message)); }, [year]);
  useEffect(() => { load(); getJson(`/api/tax/opportunities?annee=${year}`, {}).then(setStates).catch(() => {}); }, [load, year]);

  const c = useMemo(() => {
    if (s.loading || s.error || !shares || !members || shares.length !== 2) return null;
    const all = { transactions: s.transactions as any[], instruments: s.instruments as any[], dividends: s.dividends as any[], histories: s.histories as any, rates: s.rates, debts: s.debts as any[], entries: s.entriesAll as any[], employer: s.employer };
    // Vue d'un prénom : le serveur n'a envoyé que ce qui est à lui
    const mine = { ...all, listedMarketValue: s.listedMarketValue, listedInvestedCapital: s.listedInvestedCapital };
    const sides = members.map((m) => (view ? mine : sideOf(all, m, from))) as [typeof mine, typeof mine];
    return coupleTax(shares as [TaxShare, TaxShare], sides, s.taxParams as any[], year);
  }, [s.loading, s.error, s.transactions, s.instruments, s.dividends, s.histories, s.rates, s.debts, s.entriesAll, s.employer, s.listedMarketValue, s.listedInvestedCapital, s.taxParams, shares, members, view, from, year]);

  const mode: TaxMode = tax?.mode ?? c?.legal ?? "separate"; const i = members?.findIndex((m) => m.id === me) ?? 0; const who = members?.findIndex((m) => m.id === view) ?? -1;
  const opportunities = useMemo(() => {
    if (!c) return []; const params = s.taxParams as any[];
    const of = (k: number) => rankOpportunities(findOpportunities(c.own[k].profile, params, year, c.own[k].app, c.own[k].result), k === i ? states : {});
    if (who >= 0) return of(who);
    if (mode === "separate") return rankOpportunities([0, 1].flatMap((k) => of(k).map((o) => ({ ...o, key: `${o.key}~${k}`, title: `${o.title} · ${c.own[k].name}` })) as Opportunity[]), Object.fromEntries(Object.entries(states).map(([k, v]) => [`${k}~${i}`, v])));
    // Déclaration commune : « fait » ou « ignoré » vient de sa propre fiche, où il est toujours la première personne
    const moved = Object.fromEntries(Object.entries(states).map(([k, v]) => [/\D0$/.test(k) ? `${k.slice(0, -1)}${i}` : k, v]));
    return rankOpportunities(findOpportunities(c.joint.profile, params, year, c.joint.app, c.joint.result), moved);
  }, [c, s.taxParams, year, mode, states, i, who]);

  // Résultat prévu par la loi, gardé (chiffré) pour le plan du couple
  useEffect(() => {
    if (!c || view) return; const run = completeTax(c); const hash = hashInputs({ run, y: year }); if (sent.get(year) === hash) return; sent.set(year, hash);
    sendJson("/api/tax/runs?deux=1", "POST", { incomeYear: year, inputHash: hash, summary: run, changes: [] }).then((r) => { if (!r.ok) sent.delete(year); }).catch(() => sent.delete(year));
  }, [c, view, year]);

  const pick = useCallback(async (m: TaxMode): Promise<boolean> => {
    if (!tax) return false; const before = tax; const next = m === c?.legal ? null : m; setTaxSharing({ ...tax, mode: next }); // le calcul prévu par la loi suit la loi, année après année
    const r = await sendJson("/api/tax/couple", "POST", { action: "mode", mode: next }).catch(() => null); if (!r?.ok) setTaxSharing(before); return !!r?.ok;
  }, [tax, c?.legal]);
  return { c, params: s.taxParams as any[], mode, pick, opportunities, who, loading: s.loading || (!shares && !error), error: error ?? s.error ?? s.taxParamsError, refresh: () => { s.refresh(); load(); } };
}
