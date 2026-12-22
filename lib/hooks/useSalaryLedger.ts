"use client";
// Salaire mensuel (document chiffré côté serveur, strictement personnel). Enregistrement 600 ms après la dernière modification.
import { useCallback, useEffect, useRef, useState } from "react";
import { getJson, sendJson } from "@/lib/api";
import { emptyLedger, type Ledger } from "@/lib/tax/salary";

export function useSalaryLedger(year: number) {
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [encryption, setEncryption] = useState(true);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setLedger(null);
    getJson(`/api/salary?annee=${year}`).then((d) => { setEncryption(d.encryption !== false); setLedger(d.ledger ?? emptyLedger()); }).catch(() => setLedger(emptyLedger()));
  }, [year]);
  const update = useCallback((next: Ledger) => {
    setLedger(next);
    if (!encryption) return;
    if (timer.current) clearTimeout(timer.current);
    setState("saving");
    timer.current = setTimeout(async () => {
      const r = await sendJson("/api/salary", "PUT", { incomeYear: year, ledger: next }).catch(() => null);
      setState(r?.ok ? "saved" : "error");
    }, 600);
  }, [encryption, year]);
  return { ledger, update, encryption, state, ready: ledger != null };
}
