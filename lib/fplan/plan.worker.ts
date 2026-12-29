// Web Worker : le calcul du plan pluriannuel tourne hors du fil principal (même code que sur le fil principal,
// lib/fplan/computePlan). Le dernier résultat est gardé ici pour le recalcul incrémental (« changed »).
import { computePlan, type Changed, type PlanInput, type PlanResult } from "@/lib/fplan/computePlan";

let last: PlanResult | null = null; let lastKey: string | null = null;
// `base` = empreinte des entrées auxquelles `changed` se rapporte : incrémental seulement si c'est le dernier calcul fait ici
self.onmessage = (e: MessageEvent<{ id: number; input: PlanInput; changed?: Changed | null; key: string; base: string | null }>) => {
  const { id, input, changed, key, base } = e.data;
  try {
    const t0 = performance.now();
    const inc = !!changed && base != null && base === lastKey;
    last = computePlan(input, inc ? last : null, inc ? changed : null); lastKey = key;
    (self as any).postMessage({ id, ok: true, result: last, ms: performance.now() - t0 });
  } catch (err: any) {
    last = null; lastKey = null;
    (self as any).postMessage({ id, ok: false, error: err?.message ?? "Erreur de calcul du plan" });
  }
};
export {};
