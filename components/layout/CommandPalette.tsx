"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { msg } from "@/lib/i18n/layout";

// Le contenu de la recherche (index, définitions) n'est chargé qu'à la première ouverture.
const Palette = dynamic(() => import("@/components/layout/SearchPalette"), { ssr: false });

export function CommandPaletteTrigger() {
  const [open, setOpen] = useState(false);
  const [isMac, setIsMac] = useState(false);
  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const icon = <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={msg("layout.commandPalette.rechercher")} className="press md:hidden w-9 h-9 rounded-lg border border-gray-300 flex items-center justify-center text-gray-600">{icon}</button>
      <button type="button" onClick={() => setOpen(true)} aria-label={msg("layout.commandPalette.rechercher")}
        className="press hidden md:flex items-center gap-2 h-9 px-3 rounded-lg border border-gray-300 text-small text-muted hover:bg-gray-50">
        {icon}Rechercher<kbd className="text-caption border border-line rounded px-1 font-sans">{isMac ? "⌘" : "Ctrl"} K</kbd>
      </button>
      {open && createPortal(<Palette onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

