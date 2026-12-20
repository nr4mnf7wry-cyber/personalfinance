"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { SECTIONS, SAISIE, SETTINGS } from "@/lib/navigation";
import { useBlur } from "@/components/BlurToggle";

type Item = { id: string; label: string; group: "Pages" | "Actions"; keywords?: string; run: () => void };

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Palette de commandes (Ctrl/Cmd + K) : aller à une page ou lancer une action au clavier.
// Combobox ARIA : la liste suit la saisie, ↑/↓ pour choisir, Entrée pour ouvrir, Échap pour fermer.
export function CommandPaletteTrigger() {
  const [open, setOpen] = useState(false);
  const [isMac, setIsMac] = useState(false);
  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Rechercher une page ou une action"
        className="hidden md:flex items-center gap-2 h-9 px-3 rounded-lg border border-gray-300 text-small text-muted hover:bg-gray-50">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        Rechercher
        <kbd className="text-caption border border-line rounded px-1 font-sans">{isMac ? "⌘" : "Ctrl"} K</kbd>
      </button>
      {open && createPortal(<Palette onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { blurred, toggle } = useBlur();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const restore = useRef<Element | null>(null);

  const go = useCallback((href: string) => { onClose(); router.push(href); }, [onClose, router]);
  const items: Item[] = useMemo(() => {
    const pages: Item[] = [];
    for (const s of [...SECTIONS, SAISIE, SETTINGS]) for (const t of s.tabs ?? [])
      pages.push({ id: t.href, group: "Pages", label: t.label === s.label ? s.label : `${s.label} › ${t.label}`, run: () => go(t.href) });
    const actions: Item[] = [
      { id: "a-saisie", group: "Actions", label: "Saisir le mois en cours", keywords: "ajouter depense revenu solde", run: () => go("/input") },
      { id: "a-blur", group: "Actions", label: blurred ? "Afficher les montants" : "Masquer les montants", keywords: "confidentialite flou prive", run: () => { toggle(); onClose(); } },
      { id: "a-review", group: "Actions", label: "Lire la dernière revue mensuelle", keywords: "bilan mois", run: () => go("/dashboard/revues") },
      { id: "a-sim", group: "Actions", label: "Lancer une simulation probabiliste", keywords: "monte carlo projection retraite", run: () => go("/projeter/simulateur?mode=probabiliste") },
      { id: "a-employer", group: "Actions", label: "Voir mes actions de l'employeur", keywords: "rsu matching plan vesting blocage", run: () => go("/patrimoine/investissements?onglet=employeur") },
      { id: "a-export", group: "Actions", label: "Exporter mes données", keywords: "csv excel sauvegarde", run: () => go("/parametres/export") },
    ];
    return [...actions, ...pages];
  }, [blurred, toggle, go, onClose]);

  const results = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return items;
    return items.filter((i) => { const h = norm(`${i.label} ${i.keywords ?? ""} ${i.group}`); return words.every((w) => h.includes(w)); });
  }, [q, items]);

  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => {
    restore.current = document.activeElement;
    input.current?.focus();
    return () => { (restore.current as HTMLElement | null)?.focus?.(); };
  }, []);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); results[active]?.run(); }
    else if (e.key === "Tab") { e.preventDefault(); } // le focus reste dans la palette
  };
  useEffect(() => { document.getElementById(`cmd-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]" onKeyDown={onKey}>
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label="Palette de commandes" className="relative w-full max-w-lg bg-surface rounded-xl border border-line shadow-xl overflow-hidden">
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Aller à… ou action"
          role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-autocomplete="list"
          aria-activedescendant={results[active] ? `cmd-${active}` : undefined}
          className="w-full px-4 py-3.5 text-body border-b border-line outline-none bg-transparent" />
        <ul id="cmd-list" role="listbox" aria-label="Résultats" className="max-h-[50vh] overflow-y-auto py-1">
          {results.length === 0 && <li className="px-4 py-6 text-small text-muted text-center">Aucun résultat</li>}
          {results.map((r, i) => (
            <li key={r.id} id={`cmd-${i}`} role="option" aria-selected={i === active}
              onMouseMove={() => setActive(i)} onClick={() => r.run()}
              className={clsx("px-4 py-2 text-body cursor-pointer flex items-center justify-between gap-3", i === active ? "bg-cream text-ink" : "text-gray-700")}>
              <span className="truncate">{r.label}</span>
              <span className="text-caption text-muted shrink-0">{r.group === "Actions" ? "Action" : "Page"}</span>
            </li>
          ))}
        </ul>
        <p className="px-4 py-2 border-t border-line text-caption text-muted">↑ ↓ pour choisir · Entrée pour ouvrir · Échap pour fermer</p>
      </div>
    </div>
  );
}
