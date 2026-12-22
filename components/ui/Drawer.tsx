"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { msg } from "@/lib/i18n/ui";

// Panneau latéral (formulaires de détail) : à droite sur ordinateur, plein écran par le bas sur mobile.
// Accessibilité : rôle dialog modal, focus déplacé à l'ouverture et rendu à la fermeture,
// Tab maintenu dans le panneau, Échap pour fermer.
export default function Drawer({ open, title, onClose, children, footer }: {
  open: boolean; title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const restore = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    restore.current = document.activeElement;
    const first = panel.current?.querySelector<HTMLElement>("input, select, textarea, button:not([data-close])");
    (first ?? panel.current)?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prevOverflow; (restore.current as HTMLElement | null)?.focus?.(); };
  }, [open]);

  if (!open) return null;

  const swipe = swipeToClose(onClose);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key !== "Tab" || !panel.current) return;
    const f = Array.from(panel.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])"));
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  // Portail vers <body> : le panneau échappe aux marges/espacements du contenu de la page
  return createPortal(
    <div className="fixed inset-0 z-50" onKeyDown={onKey}>
      <div className="dimmer absolute inset-0 bg-ink/30" onClick={onClose} aria-hidden="true" />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="drawer-title" tabIndex={-1} {...swipe}
        className="drawer-panel absolute inset-x-0 bottom-0 max-h-[92vh] rounded-t-2xl sm:rounded-none sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[34rem] bg-surface shadow-elev-2 flex flex-col outline-none">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-line">
          <h2 id="drawer-title" className="text-h2 text-ink">{title}</h2>
          <button data-close type="button" onClick={onClose} aria-label={msg("ui.drawer.fermer")} className="w-9 h-9 rounded-lg hover:bg-gray-100 flex items-center justify-center text-muted">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-line flex flex-wrap gap-2 justify-end pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

/** Mobile : un glissement vers le bas de plus de 80 px sur la poignée haute du panneau le ferme. */
function swipeToClose(onClose: () => void) {
  let y0: number | null = null;
  return {
    onTouchStart: (e: React.TouchEvent) => { y0 = e.touches[0].clientY; },
    onTouchEnd: (e: React.TouchEvent) => {
      if (y0 == null) return;
      const dy = e.changedTouches[0].clientY - y0; y0 = null;
      const scroller = (e.target as HTMLElement).closest(".overflow-y-auto");
      if (dy > 80 && window.innerWidth < 640 && (!scroller || scroller.scrollTop <= 0)) onClose();
    },
  };
}
