// Web Worker : la simulation tourne hors du fil principal (l'interface ne se fige pas).
import { runMonteCarlo, McInput } from "@/lib/finance/montecarlo";

self.onmessage = (e: MessageEvent<{ id: number; input: McInput }>) => {
  try {
    const out = runMonteCarlo(e.data.input);
    (self as any).postMessage({ id: e.data.id, ok: true, out });
  } catch (err: any) {
    (self as any).postMessage({ id: e.data.id, ok: false, error: err?.message ?? "Erreur de simulation" });
  }
};
export {};
