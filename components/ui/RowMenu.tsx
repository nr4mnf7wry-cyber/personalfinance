"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

// Menu d'actions d'une ligne de tableau : bouton « ⋯ » accessible, actions avec libellé + icône.
// Les actions destructives sont en rouge ; la confirmation passe par la boîte de dialogue de l'application.
export type RowAction = { label: string; icon?: "edit" | "delete" | "prepay" | "view" | "hide"; onClick: () => void; destructive?: boolean };

const ICONS: Record<NonNullable<RowAction["icon"]>, React.ReactNode> = {
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />,
  delete: <path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  prepay: <path d="M12 3v18M7 8l5-5 5 5M5 21h14" />,
  view: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  hide: <path d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 6.6C3.8 8.4 2 12 2 12s3.5 6 10 6a9.7 9.7 0 0 0 4.4-1" />,
};

export default function RowMenu({ actions, label = "Actions" }: { actions: RowAction[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  const onKey = (e: React.KeyboardEvent) => {
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { setOpen(false); btn.current?.focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
  };
  return (
    <div className="relative inline-block" ref={ref} onKeyDown={onKey}>
      <button ref={btn} type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={label}
        className="w-9 h-9 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-600">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-1 z-20 bg-surface border border-line rounded-lg shadow-lg py-1 min-w-[220px]">
          {actions.map((a) => (
            <button key={a.label} role="menuitem" type="button" onClick={() => { setOpen(false); a.onClick(); }}
              className={clsx("w-full flex items-center gap-2.5 px-3.5 py-2 text-body text-left hover:bg-gray-50 focus:bg-gray-50", a.destructive ? "text-negative" : "text-gray-700")}>
              {a.icon && <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[a.icon]}</svg>}
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
