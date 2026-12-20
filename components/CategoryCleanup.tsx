"use client";

import { useMemo, useState } from "react";
import Button from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import { useToast } from "@/components/ui/Toast";
import { cleanupSuggestions } from "@/lib/categoryNames";
import type { Preferences } from "@/lib/usePreferences";

// Nettoyage des noms de catégories, proposé une fois : rien n'est renommé sans validation explicite.
// Le renommage met aussi à jour l'historique des saisies (API catégories).
export default function CategoryCleanup({ categories, prefs, update, onDone, forceOpen = false, onClose }: {
  categories: { id: string; name: string; group: string }[]; prefs: Preferences; update: (p: Preferences) => void;
  onDone: () => void; forceOpen?: boolean; onClose?: () => void;
}) {
  const toast = useToast();
  const suggestions = useMemo(() => cleanupSuggestions(categories), [categories]);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Record<string, { on: boolean; to: string }>>({});
  const [busy, setBusy] = useState(false);
  const isOpen = open || forceOpen;
  const close = () => { setOpen(false); onClose?.(); };
  const val = (id: string, to: string) => picked[id] ?? { on: true, to };

  if (!suggestions.length) return null;

  async function apply() {
    setBusy(true);
    const todo = suggestions.map((s) => ({ ...s, ...val(s.id, s.to) })).filter((s) => s.on && s.to.trim() && s.to.trim() !== s.from);
    let ok = 0;
    for (const s of todo) {
      const r = await fetch(`/api/categories/${s.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: s.to.trim() }) });
      if (r.ok) ok++;
    }
    setBusy(false); close();
    update({ categoryCleanupDismissed: true });
    toast(ok === todo.length ? `${ok} catégorie${ok > 1 ? "s" : ""} renommée${ok > 1 ? "s" : ""}.` : `${ok} sur ${todo.length} renommées ; les autres ont échoué.`, ok === todo.length ? "success" : "error");
    onDone();
  }

  return (
    <>
      {!prefs.categoryCleanupDismissed && !forceOpen && (
        <div className="rounded-lg border border-line bg-surface px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-small text-ink">{suggestions.length} nom{suggestions.length > 1 ? "s" : ""} de catégorie peu{suggestions.length > 1 ? "vent" : "t"} être harmonisé{suggestions.length > 1 ? "s" : ""} (français, majuscule initiale). Rien ne change sans votre accord.</p>
          <span className="flex gap-2">
            <Button variant="secondary" onClick={() => setOpen(true)}>Voir les suggestions</Button>
            <Button variant="ghost" onClick={() => update({ categoryCleanupDismissed: true })}>Ne plus proposer</Button>
          </span>
        </div>
      )}
      <Drawer open={isOpen} title="Harmoniser les noms de catégories" onClose={close}
        footer={<><Button onClick={close}>Annuler</Button><Button variant="primary" onClick={apply} disabled={busy}>{busy ? "Renommage…" : "Renommer la sélection"}</Button></>}>
        <p className="text-small text-muted">Le nouveau nom s'applique aussi à l'historique de vos saisies. Décochez ou modifiez une proposition si nécessaire.</p>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {suggestions.map((s) => {
            const v = val(s.id, s.to);
            return (
              <li key={s.id} className="py-2.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 items-center text-small">
                <input type="checkbox" aria-label={`Renommer ${s.from}`} checked={v.on} onChange={(e) => setPicked({ ...picked, [s.id]: { ...v, on: e.target.checked } })} />
                <div className="min-w-0">
                  <p className="text-muted line-through truncate">{s.from}</p>
                  <label className="sr-only" htmlFor={`to-${s.id}`}>Nouveau nom pour {s.from}</label>
                  <input id={`to-${s.id}`} value={v.to} onChange={(e) => setPicked({ ...picked, [s.id]: { ...v, to: e.target.value } })}
                    className="mt-1 w-full border border-gray-300 rounded-lg px-2.5 py-1.5 bg-surface" />
                </div>
              </li>
            );
          })}
        </ul>
      </Drawer>
    </>
  );
}
