"use client";
import clsx from "clsx";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { forgetCouple, useCouple } from "@/lib/couple/client";
import { msg } from "@/lib/i18n/layout";

/** Menu du compte : s'ouvre vers le bas (barre mobile) ou vers le haut (bas du menu latéral). */
export default function AccountMenu({ isAdmin, up = false }: { isAdmin: boolean; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onDown(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); }
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") setOpen(false); }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, []);
  const item = "block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50";
  const close = () => setOpen(false); const { members } = useCouple();
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" aria-label={msg("layout.nav.menu_du_compte")}
        className="w-9 h-9 rounded-lg border border-gray-300 hover:bg-gray-50 flex items-center justify-center text-gray-600">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
        </svg>
      </button>
      {open && (
        <div role="menu" className={clsx("absolute z-20 card pop-in bg-surface shadow-elev-2 py-1 min-w-[200px]", up ? "left-0 bottom-full mb-2" : "right-0 top-full mt-2")}>
          <Link role="menuitem" href="/parametres" className={item} onClick={close}>{msg("layout.taxLines.parametres")}</Link>
          <Link role="menuitem" href="/parametres/categories" className={item} onClick={close}>{msg("layout.nav.categories")}</Link>
          <Link role="menuitem" href="/parametres/charges-fixes" className={item} onClick={close}>Charges fixes</Link>
          <Link role="menuitem" href="/parametres/planification" className={item} onClick={close}>Planification</Link>
          <Link role="menuitem" href="/parametres/foyer" className={item} onClick={close}>{members ? "Compte à deux" : "Ménage"}</Link>
          {members && <Link role="menuitem" href="/parametres/historique" className={item} onClick={close}>Historique</Link>}
          <Link role="menuitem" href="/parametres/fiscalite" className={item} onClick={close}>{msg("layout.nav.parametres_fiscaux")}</Link>
          <Link role="menuitem" href="/parametres/export" className={item} onClick={close}>{msg("layout.nav.export")}</Link>
          {isAdmin && <Link role="menuitem" href="/admin" className={item} onClick={close}>{msg("layout.nav.admin")}</Link>}
          <div className="my-1 border-t border-[var(--border)]" />
          <button role="menuitem" className={item} onClick={() => { forgetCouple(); signOut({ callbackUrl: "/login" }); }}>{msg("layout.nav.deconnexion")}</button>
        </div>
      )}
    </div>
  );
}
