"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { HelpButton } from "@/components/help/Help";
import { BlurToggleButton } from "@/components/layout/BlurToggle";
import { CommandPaletteTrigger } from "@/components/layout/CommandPalette";
import CondensedBar from "@/components/layout/CondensedBar";
import { usePendingPath } from "@/components/layout/pendingPath";
import RatesNotice from "@/components/layout/RatesNotice";
import { getJson } from "@/lib/api";
import { msg } from "@/lib/i18n/layout";
import { SECTIONS, SAISIE, SETTINGS } from "@/lib/navigation";

const inSection = (path: string, href: string) => path === href || path.startsWith(href + "/");

export default function Nav() {
  const pending = usePendingPath();
  const current = usePathname();
  const pathname = pending ?? current ?? "";
  const [isAdmin, setIsAdmin] = useState(false);
  const onSaisie = inSection(pathname, "/input");
  const active = onSaisie ? SAISIE : inSection(pathname, "/parametres") ? SETTINGS : SECTIONS.find((s) => inSection(pathname, s.base ?? s.href));

  useEffect(() => {
    getJson("/api/admin/is-admin").then((d) => setIsAdmin(!!d.isAdmin)).catch(() => {});
  }, []);

  return (
    <>
    <header className="app-header glass border-b border-line">
      <CondensedBar />
      <nav aria-label={msg("layout.nav.navigation_principale")} className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-6 min-w-0">
          <Link href="/dashboard" className="font-semibold flex items-center gap-2 tracking-tight shrink-0">
            <span className="w-2 h-2 rounded-full bg-accent-strong inline-block" aria-hidden="true" />
            <span className="hidden min-[420px]:inline sm:hidden lg:inline">{msg("layout.nav.budget_patrimoine")}</span>
            <span className="min-[420px]:hidden sm:inline lg:hidden">B&P</span>
          </Link>
          <ul className="hidden sm:flex gap-6">
            {SECTIONS.map((s) => {
              const isActive = !onSaisie && inSection(pathname, s.base ?? s.href);
              return (
                <li key={s.href} className="shrink-0">
                  <Link
                    href={s.href}
                    aria-current={isActive ? "page" : undefined}
                    className={clsx(
                      "text-sm h-14 flex items-center border-b-2 -mb-px transition-colors whitespace-nowrap",
                      isActive ? "border-accent text-ink font-medium" : "border-transparent text-gray-500 hover:text-gray-900"
                    )}
                  >
                    {s.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <CommandPaletteTrigger />
          <Link
            href="/input?ajouter=1"
            className={clsx(
              "hidden sm:flex text-sm px-3 py-1.5 min-h-[36px] rounded-lg border font-medium items-center gap-1.5 transition-colors",
              onSaisie ? "bg-accent-strong text-white border-accent" : "border-accent text-accent-strong hover:bg-cream"
            )}
          >
            <span aria-hidden="true">+</span>{msg("layout.nav.saisie")}
          </Link>
          <HelpButton />
          <BlurToggleButton />
          <AccountMenu isAdmin={isAdmin} />
        </div>
      </nav>

      {/* Sous-pages toujours visibles (pas de menu déroulant à ouvrir pour les découvrir) */}
      {active?.tabs && (
        <div className="border-t border-[var(--border)]">
          <nav aria-label={`Pages de ${active.label}`} className="max-w-6xl mx-auto px-4">
            <ul className="flex gap-1 overflow-x-auto no-scrollbar tabs-scroll">
              {active.tabs.map((t) => {
                const isActive = pathname === t.href;
                return (
                  <li key={t.href} className="shrink-0">
                    <Link
                      href={t.href}
                      aria-current={isActive ? "page" : undefined}
                      className={clsx(
                        "inline-block text-sm px-3 py-2.5 border-b-2 -mb-px transition-colors whitespace-nowrap",
                        isActive ? "border-ink text-ink font-medium" : "border-transparent text-gray-500 hover:text-gray-900"
                      )}
                    >
                      {t.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      )}
      <RatesNotice />
    </header>

      {/* Mobile : 3 sections + Saisie au centre, dans la zone du pouce */}
      <nav aria-label={msg("layout.nav.sections")} className="bottom-bar sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line pb-[env(safe-area-inset-bottom)]">
        <ul className="grid grid-cols-4 items-end">
          {[SECTIONS[0], SECTIONS[1], null, SECTIONS[2]].map((s) => { // ordre : Accueil, Plan, +, Patrimoine
            if (!s) return (
              <li key="saisie" className="flex justify-center">
                <Link href="/input?ajouter=1" aria-current={onSaisie ? "page" : undefined} aria-label="Saisie : ajouter une dépense aujourd'hui"
                  className={clsx("-mt-5 w-14 h-14 rounded-full flex items-center justify-center shadow-elev-2 ring-4 ring-surface transition-colors",
                    onSaisie ? "bg-ink text-surface" : "bg-accent-strong text-white")}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                </Link>
              </li>
            );
            const isActive = !onSaisie && inSection(pathname, s.base ?? s.href);
            return (
              <li key={s.href}>
                <Link href={s.href} aria-current={isActive ? "page" : undefined}
                  className={clsx("flex flex-col items-center gap-0.5 py-2 text-[11px] min-h-[56px] justify-center", isActive ? "text-ink font-medium" : "text-muted")}>
                  <span className={isActive ? "text-accent-strong" : ""}><SectionIcon href={s.href} /></span>
                  {s.label === "Vue d'ensemble" ? "Accueil" : s.short ?? s.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

function SectionIcon({ href }: { href: string }) {
  const p = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, "aria-hidden": true } as const;
  if (href === "/dashboard") return <svg {...p}><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>;
  if (href === "/plan") return <svg {...p}><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 14.5h2" /></svg>;
  if (href === "/plan/objectifs") return <svg {...p}><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></svg>;
  if (href === "/patrimoine") return <svg {...p}><path d="M4 20V10l8-6 8 6v10" /><path d="M9 20v-6h6v6" /></svg>;
  return <svg {...p}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="0.8" fill="currentColor" /></svg>;
}

function AccountMenu({ isAdmin }: { isAdmin: boolean }) {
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
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={msg("layout.nav.menu_du_compte")}
        className="w-9 h-9 rounded-lg border border-gray-300 hover:bg-gray-50 flex items-center justify-center text-gray-600"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 z-20 card bg-surface shadow-elev-2 py-1 min-w-[180px]">
          <Link role="menuitem" href="/parametres" className={item} onClick={() => setOpen(false)}>{msg("layout.taxLines.parametres")}</Link>
          <Link role="menuitem" href="/parametres/categories" className={item} onClick={() => setOpen(false)}>{msg("layout.nav.categories")}</Link>
          <Link role="menuitem" href="/parametres/charges-fixes" className={item} onClick={() => setOpen(false)}>Charges fixes</Link>
          <Link role="menuitem" href="/parametres/planification" className={item} onClick={() => setOpen(false)}>Planification</Link>
          <Link role="menuitem" href="/parametres/foyer" className={item} onClick={() => setOpen(false)}>Ménage</Link>
          <Link role="menuitem" href="/parametres/fiscalite" className={item} onClick={() => setOpen(false)}>{msg("layout.nav.parametres_fiscaux")}</Link>
          <Link role="menuitem" href="/parametres/export" className={item} onClick={() => setOpen(false)}>{msg("layout.nav.export")}</Link>
          {isAdmin && <Link role="menuitem" href="/admin" className={item} onClick={() => setOpen(false)}>{msg("layout.nav.admin")}</Link>}
          <div className="my-1 border-t border-[var(--border)]" />
          <button role="menuitem" className={item} onClick={() => signOut({ callbackUrl: "/login" })}>{msg("layout.nav.deconnexion")}</button>
        </div>
      )}
    </div>
  );
}
