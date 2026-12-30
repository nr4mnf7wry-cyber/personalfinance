"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { msg } from "@/lib/i18n/layout";

// Le contenu de la recherche (index, définitions) n'est chargé qu'à la première ouverture.
const Palette = dynamic(() => import("@/components/layout/SearchPalette"), { ssr: false });

const OPEN_EVENT = "app:recherche";

/** Palette et raccourci ⌘K / Ctrl K : monté UNE fois ; les boutons « Rechercher » l'ouvrent par un événement. */
export default function CommandPaletteHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); } };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey); window.addEventListener(OPEN_EVENT, onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(OPEN_EVENT, onOpen); };
  }, []);
  return open ? createPortal(<Palette onClose={() => setOpen(false)} />, document.body) : null;
}

/** Bouton de recherche : icône seule (barre mobile) ou large avec raccourci (menu latéral). */
export function SearchButton({ wide = false }: { wide?: boolean }) {
  const [isMac, setIsMac] = useState(false);
  useEffect(() => { setIsMac(/Mac|iPhone|iPad/.test(navigator.platform)); }, []);
  const icon = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="shrink-0"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>;
  const open = () => window.dispatchEvent(new Event(OPEN_EVENT));
  if (!wide) return <button type="button" onClick={open} aria-label={msg("layout.commandPalette.rechercher")} className="press w-9 h-9 rounded-lg border border-gray-300 flex items-center justify-center text-gray-600">{icon}</button>;
  return (
    <button type="button" onClick={open} aria-label={msg("layout.commandPalette.rechercher")} className="side-search press">
      {icon}<span className="side-label flex-1 flex items-center justify-between">Rechercher<kbd className="text-caption border border-line rounded px-1 font-sans">{isMac ? "⌘" : "Ctrl"} K</kbd></span>
    </button>
  );
}
