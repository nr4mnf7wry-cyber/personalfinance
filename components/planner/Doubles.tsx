"use client";
// Charges fixes comptées deux fois (tous les mois) : le même montant est dans le total du mois et payé dans le calendrier.
// Signalées, corrigées seulement d'un clic : le paiement daté reste.
import { useCallback, useEffect, useState } from "react";
import Amount from "@/components/ui/Amount";
import { useToast } from "@/components/ui/Toast";
import { errorOf, getJson, sendJson } from "@/lib/api";
import { MONTH_LABELS } from "@/lib/budget/categories";
import type { Double } from "@/lib/calendar/consistency";
import { useCouple } from "@/lib/couple/client";

export default function Doubles({ onFixed }: { onFixed: () => void }) {
  const [list, setList] = useState<Double[]>([]); const [busy, setBusy] = useState(false); const toast = useToast(); const { locked } = useCouple();
  const load = useCallback(() => getJson<Double[]>("/api/days/doubles", []).then(setList).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  if (locked || !list.length) return null;
  async function fix(d: Double) {
    setBusy(true); const r = await sendJson("/api/days/doubles", "POST", { year: d.year, month: d.month, category: d.category }).catch(() => null); setBusy(false);
    if (!r?.ok) { toast(await errorOf(r, "Correction impossible"), "error"); return; }
    toast(`${d.category}, ${MONTH_LABELS[d.month - 1].toLowerCase()} ${d.year} : double retiré`, "success"); load(); onFixed();
  }
  return (
    <details className="text-small" open={list.length <= 3}>
      <summary className="cursor-pointer text-warning font-medium">Comptées deux fois · {list.length}</summary>
      <ul className="mt-2 divide-y divide-line border-y border-line max-w-xl">
        {list.map((d) => <li key={`${d.year}-${d.month}-${d.category}`} className="flex items-center gap-3 py-2">
          <span className="min-w-0 flex-1 truncate">{d.category} <span className="text-muted">· {MONTH_LABELS[d.month - 1].toLowerCase()} {d.year}</span></span><Amount value={d.amount} />
          <button type="button" disabled={busy} className="underline text-ink" aria-label={`Retirer le double de ${d.category}, ${MONTH_LABELS[d.month - 1]} ${d.year}`} onClick={() => fix(d)}>Retirer</button></li>)}
      </ul>
    </details>
  );
}
