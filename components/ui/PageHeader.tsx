"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRegisterTitle } from "@/lib/hooks/usePageChrome";
import { msg } from "@/lib/i18n/ui";

export type MenuAction = { label: string; href?: string; onClick?: () => void };

// En-tête de page commun : titre, contexte ; à droite : sélecteur de période / action principale
// (children), puis les actions secondaires regroupées dans un menu « ⋯ ».
export default function PageHeader({ title, subtitle, back, children, menu }: {
  title: string; subtitle?: React.ReactNode; back?: { href: string; label: string }; children?: React.ReactNode; menu?: MenuAction[];
}) {
  useRegisterTitle(title);
  return (
    // Une seule ligne : titre à gauche, actions à droite (le menu « ⋯ » reste à côté du titre, y compris sur mobile)
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 mb-6">
      <div className="min-w-0 flex-1 basis-[11rem]">
        {back && <Link href={back.href} className="text-small text-muted hover:text-ink">‹ {back.label}</Link>}
        <h1 className="page-title text-h1 text-ink">{title}</h1>
        {subtitle && <p className="text-small text-muted mt-0.5">{subtitle}</p>}
      </div>
      {(children || menu?.length) && (
        <div className="flex flex-wrap items-center gap-2">
          {children}
          {menu && menu.length > 0 && <MoreMenu actions={menu} />}
        </div>
      )}
    </div>
  );
}

function MoreMenu({ actions }: { actions: MenuAction[] }) {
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
  const item = "block w-full text-left px-4 py-2 text-body text-gray-700 hover:bg-gray-50 focus:bg-gray-50";
  return (
    <div className="relative" ref={ref} onKeyDown={onKey}>
      <button ref={btn} type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={msg("ui.pageHeader.autres_actions")}
        className="h-9 w-9 rounded-lg border border-gray-300 hover:bg-gray-50 flex items-center justify-center text-gray-600">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 z-20 bg-surface border border-line rounded-lg shadow-elev-2 py-1 min-w-[200px]">
          {actions.map((a) => a.href
            ? <Link key={a.label} role="menuitem" href={a.href} className={item} onClick={() => setOpen(false)}>{a.label}</Link>
            : <button key={a.label} role="menuitem" type="button" className={item} onClick={() => { setOpen(false); a.onClick?.(); }}>{a.label}</button>)}
        </div>
      )}
    </div>
  );
}
