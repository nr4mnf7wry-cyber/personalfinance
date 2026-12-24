"use client";
// Calcul fiscal hors du fil principal, mémorisé par empreinte des entrées.
// - Revenir sur la page avec les mêmes données : résultat rendu immédiatement (aucun recalcul).
// - Données modifiées : l'ancien résultat reste affiché (marqué « calcul en cours ») jusqu'au nouveau.
// - Worker indisponible ou résultat non transférable : repli sur le fil principal, même moteur.
import { useEffect, useRef, useState } from "react";
import { computeTax, hashInputs, type AppTaxData, type TaxResult } from "@/lib/tax/engine";
import { findOpportunities, type Opportunity } from "@/lib/tax/opportunities";
import type { TaxParam } from "@/lib/tax/params";
import type { TaxProfile } from "@/lib/tax/profile";

type Out = { result: TaxResult; opportunities: Opportunity[] };
const memo = new Map<string, Out>();
let worker: Worker | null | undefined;
let seq = 0;
const pending = new Map<number, (o: Out | null) => void>();
function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./tax.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<any>) => { const r = pending.get(e.data.id); if (!r) return; pending.delete(e.data.id); r(e.data.ok ? { result: e.data.result, opportunities: e.data.opportunities } : null); };
    worker.onerror = () => { pending.forEach((r) => r(null)); pending.clear(); worker = null; };
  } catch { worker = null; }
  return worker;
}
const mainThread = (profile: TaxProfile, params: TaxParam[], year: number, app: AppTaxData): Out => {
  const result = computeTax(profile, params, year, app);
  return { result, opportunities: findOpportunities(profile, params, year, app, result) };
};
function compute(profile: TaxProfile, params: TaxParam[], year: number, app: AppTaxData): Promise<Out> {
  const w = getWorker();
  if (!w) return new Promise((res) => setTimeout(() => res(mainThread(profile, params, year, app)), 0));
  return new Promise((res) => {
    const id = ++seq;
    pending.set(id, (o) => res(o ?? mainThread(profile, params, year, app)));
    try { w.postMessage({ id, profile, params, year, app, today: Date.now() }); }
    catch { pending.delete(id); res(mainThread(profile, params, year, app)); }
  });
}

export function useTaxCompute(profile: TaxProfile | null, params: TaxParam[], year: number, app: AppTaxData | null) {
  const key = profile && app ? `${year}:${hashInputs({ profile, app, p: params.map((p: any) => `${p.key}${p.value}${p.status}${p.incomeYear ?? ""}`) })}:${new Date().toDateString()}` : null;
  const [out, setOut] = useState<Out | null>(() => (key ? memo.get(key) ?? null : null));
  const [busy, setBusy] = useState(false);
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!key) { setOut(null); return; }
    last.current = key;
    const hit = memo.get(key);
    if (hit) { setOut(hit); setBusy(false); return; }
    setBusy(true);
    compute(profile!, params, year, app!).then((o) => {
      memo.set(key, o); if (memo.size > 20) memo.delete(memo.keys().next().value as string);
      if (last.current === key) { setOut(o); setBusy(false); }
    });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { result: out?.result ?? null, opportunities: out?.opportunities ?? [], busy };
}
