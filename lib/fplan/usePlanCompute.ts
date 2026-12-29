"use client";
// Calcul du plan pluriannuel hors du fil principal (lib/fplan/plan.worker.ts), mémorisé par empreinte des entrées.
// - Mêmes entrées : résultat rendu immédiatement (aucun recalcul).
// - Entrées modifiées : l'ancien résultat reste affiché (busy) jusqu'au nouveau ; `changed` (lignes ou années touchées)
//   permet au worker un recalcul incrémental (résultat identique au recalcul complet).
// - Worker indisponible : repli sur le fil principal, même moteur.
import { useEffect, useMemo, useRef, useState } from "react";
import { computePlan, type Changed, type PlanInput, type PlanResult } from "@/lib/fplan/computePlan";
import { hashInputs } from "@/lib/tax/engine";

const memo = new Map<string, PlanResult>();
let worker: Worker | null | undefined;
let seq = 0;
let mainLast: PlanResult | null = null; let mainKey: string | null = null;
const pending = new Map<number, (r: PlanResult | null) => void>();
function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./plan.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<any>) => { const r = pending.get(e.data.id); if (!r) return; pending.delete(e.data.id); r(e.data.ok ? e.data.result : null); };
    worker.onerror = () => { pending.forEach((r) => r(null)); pending.clear(); worker = null; };
  } catch { worker = null; }
  return worker;
}
const onMain = (input: PlanInput, changed: Changed | null, key: string, base: string | null) => {
  const inc = !!changed && base != null && base === mainKey;
  mainLast = computePlan(input, inc ? mainLast : null, inc ? changed : null); mainKey = key; return mainLast;
};
function compute(input: PlanInput, changed: Changed | null, key: string, base: string | null): Promise<PlanResult> {
  const w = getWorker();
  if (!w) return new Promise((res) => setTimeout(() => res(onMain(input, changed, key, base)), 0));
  return new Promise((res) => {
    const id = ++seq;
    pending.set(id, (r) => res(r ?? onMain(input, null, key, null)));
    try { w.postMessage({ id, input, changed, key, base }); } catch { pending.delete(id); res(onMain(input, null, key, null)); }
  });
}

export function usePlanCompute(input: PlanInput | null, changed: Changed | null = null) {
  // empreinte calculée une fois par entrée (JSON de tout le plan : jamais à chaque rendu)
  const key = useMemo(() => (input ? hashInputs(input) : null), [input]);
  const [result, setResult] = useState<PlanResult | null>(() => (key ? memo.get(key) ?? null : null));
  const [busy, setBusy] = useState(false);
  const last = useRef<string | null>(null);
  const prevKey = useRef<string | null>(null); // entrées précédentes (celles auxquelles `changed` se rapporte)
  useEffect(() => {
    if (!key || !input) { setResult(null); return; }
    last.current = key;
    const hit = memo.get(key);
    if (hit) { prevKey.current = key; setResult(hit); setBusy(false); return; }
    const base = prevKey.current; prevKey.current = key;
    setBusy(true);
    compute(input, changed, key, base).then((r) => {
      memo.set(key, r); if (memo.size > 10) memo.delete(memo.keys().next().value as string);
      if (last.current === key) { setResult(r); setBusy(false); }
    });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { result, busy };
}
