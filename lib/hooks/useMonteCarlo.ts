"use client";
import { useCallback, useEffect, useRef } from "react";
import { runMonteCarlo, McInput, McOutput } from "@/lib/finance/montecarlo";

// Exécute la simulation dans un Web Worker (repli sur le fil principal si indisponible).
export function useMonteCarlo() {
  const worker = useRef<Worker | null>(null);
  const pending = useRef(new Map<number, { resolve: (o: McOutput) => void; reject: (e: Error) => void }>());
  const seq = useRef(0);
  useEffect(() => {
    try {
      worker.current = new Worker(new URL("./mc.worker.ts", import.meta.url));
      worker.current.onmessage = (e: MessageEvent<any>) => {
        const p = pending.current.get(e.data.id); if (!p) return;
        pending.current.delete(e.data.id);
        e.data.ok ? p.resolve(e.data.out) : p.reject(new Error(e.data.error));
      };
    } catch { worker.current = null; }
    return () => { worker.current?.terminate(); worker.current = null; };
  }, []);
  return useCallback((input: McInput) => new Promise<McOutput>((resolve, reject) => {
    if (!worker.current) {
      setTimeout(() => { try { resolve(runMonteCarlo(input)); } catch (e: any) { reject(e); } }, 0);
      return;
    }
    const id = ++seq.current;
    pending.current.set(id, { resolve, reject });
    worker.current.postMessage({ id, input });
  }), []);
}
