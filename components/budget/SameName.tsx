"use client";
// Même intitulé sur deux lignes (ex. « Crèche » fixe et « Crèche » variable) : réunies d'un clic, ou gardées séparées.
import { useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { sameNames, unite, type Twin } from "@/lib/budget/sameName";
import { useCouple } from "@/lib/couple/client";
import { usePreferences } from "@/lib/hooks/usePreferences";

const G: Record<string, string> = { fixes: "fixe", variables: "variable" };
export default function SameName({ cats, onDone }: { cats: Parameters<typeof sameNames>[0]; onDone: () => void }) {
  const { prefs, update, ready } = usePreferences(); const { locked } = useCouple(); const toast = useToast(); const [busy, setBusy] = useState(false);
  const list = ready ? sameNames(cats, prefs.keptApart) : []; if (locked || !list.length) return null;
  async function join(t: Twin) {
    setBusy(true); const err = await unite(t.drop, t.keep); setBusy(false);
    toast(err ?? `${t.keep.name} : une seule ligne`, err ? "error" : "success"); if (!err) onDone();
  }
  return (
    <details className="text-small" open={list.length <= 3}>
      <summary className="cursor-pointer text-warning font-medium">Même intitulé · {list.length}</summary>
      <ul className="mt-2 divide-y divide-line border-y border-line max-w-xl">
        {list.map((t) => <li key={t.drop.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
          <span className="min-w-0 flex-1 truncate">{t.keep.name}{t.keep.name !== t.drop.name && ` et ${t.drop.name}`} <span className="text-muted">· {t.keep.group === t.drop.group ? "deux lignes" : `${G[t.keep.group]} et ${G[t.drop.group]}`}</span></span>
          <button type="button" disabled={busy} className="underline text-ink" aria-label={`Réunir ${t.keep.name}`} onClick={() => join(t)}>Réunir</button>
          <button type="button" className="text-muted hover:underline" aria-label={`Garder ${t.keep.name} séparées`} onClick={() => update({ keptApart: [...(prefs.keptApart ?? []), t.key] })}>Garder séparées</button></li>)}
      </ul>
    </details>
  );
}
