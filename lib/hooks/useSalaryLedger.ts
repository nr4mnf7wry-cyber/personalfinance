"use client";
// Salaire mensuel (document chiffré côté serveur, strictement personnel). Enregistrement 600 ms après la dernière modification.
// Jamais d'enregistrement tant que la lecture n'est pas confirmée (lu ou absent) : un registre illisible
// ou une lecture en échec n'est pas « rien d'enregistré » (lib/docLoad.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { getJson, sendJson } from "@/lib/api";
import { canAutosave, docLoadError, docLoadMessage, docLoadOf, type DocLoad } from "@/lib/docLoad";
import { emptyLedger, type Ledger } from "@/lib/tax/salary";

export function useSalaryLedger(year: number) {
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [encryption, setEncryption] = useState(true);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [load, setLoadState] = useState<DocLoad<Ledger>>({ status: "loading" });
  const loadRef = useRef<DocLoad<Ledger>>({ status: "loading" }); // lu par update (jamais un état périmé)
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setLoad = (l: DocLoad<Ledger>) => { loadRef.current = l; setLoadState(l); };
  const reload = useCallback(() => {
    const n = ++seq.current;
    setLedger(null); setLoad({ status: "loading" });
    getJson(`/api/salary?annee=${year}`).then((d) => {
      if (n !== seq.current) return;
      const l = docLoadOf<Ledger>(d, "ledger");
      setEncryption(d?.encryption !== false); setLoad(l);
      setLedger(l.status === "ok" ? l.doc : l.status === "absent" ? emptyLedger() : null);
    }).catch((e) => { if (n === seq.current) setLoad(docLoadError(e)); });
  }, [year]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [reload]);
  const update = useCallback((next: Ledger) => {
    if (!canAutosave(loadRef.current)) return; // document non lu : rien n'est modifié ni envoyé
    setLedger(next);
    if (!encryption) return;
    if (timer.current) clearTimeout(timer.current);
    setState("saving");
    timer.current = setTimeout(async () => {
      const r = await sendJson("/api/salary", "PUT", { incomeYear: year, ledger: next }).catch(() => null);
      setState(r?.ok ? "saved" : "error");
    }, 600);
  }, [encryption, year]);
  return { ledger, update, encryption, state, ready: ledger != null, loadError: docLoadMessage(load, "salaire mensuel"), reload };
}
