"use client";

// Aide contextuelle : bouton « ? » → panneau latéral avec les définitions utiles à la page,
// et les notes de la page (<Note>), qui ne s'affichent que dans ce panneau.
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { createContext, useContext, useState } from "react";
import { createPortal } from "react-dom";
import Drawer from "@/components/ui/Drawer";
import { msg } from "@/lib/i18n/help";

const Ctx = createContext<{ open: boolean; setOpen: (v: boolean) => void; notes: HTMLElement | null; setNotes: (e: HTMLElement | null) => void }>({ open: false, setOpen: () => {}, notes: null, setNotes: () => {} });

export function HelpProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<HTMLElement | null>(null);
  return <Ctx.Provider value={{ open, setOpen, notes, setNotes }}>{children}<HelpPanel /></Ctx.Provider>;
}

/** Explication de la page : invisible sur la page, affichée dans le panneau d'aide. */
export function Note({ children }: { children: React.ReactNode }) {
  const { notes } = useContext(Ctx);
  return notes ? createPortal(<p className="text-small text-muted border-l-2 border-line pl-3">{children}</p>, notes) : null;
}

export function HelpButton() {
  const { setOpen } = useContext(Ctx);
  return (
    <button type="button" onClick={() => setOpen(true)} aria-label={msg("help.help.aide_sur_cette_page")} title={msg("help.help.aide_sur_cette_page")}
      className="press w-9 h-9 rounded-lg border border-gray-300 hover:bg-gray-50 flex items-center justify-center text-gray-600 text-sm font-semibold">?</button>
  );
}

const HelpConcepts = dynamic(() => import("@/components/help/HelpConcepts"), { ssr: false });

function HelpPanel() {
  const { open, setOpen, setNotes } = useContext(Ctx);
  const path = usePathname() ?? "/";
  return (
    <Drawer open={open} title={msg("help.help.aide")} onClose={() => { setOpen(false); setNotes(null); }}>
      <div className="space-y-6">
        <section aria-label={msg("help.help.sur_cette_page")} className="space-y-2" ref={(el) => { if (open && el) setNotes(el.querySelector<HTMLElement>("[data-notes]")); }}>
          <h3 className="text-small font-semibold text-ink">{msg("help.help.sur_cette_page")}</h3>
          <div data-notes className="space-y-2 empty:hidden" />
        </section>
        {open && <HelpConcepts path={path} onNavigate={() => setOpen(false)} />}
      </div>
    </Drawer>
  );
}
