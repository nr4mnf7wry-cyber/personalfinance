"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import ViewSwitch from "@/components/couple/ViewSwitch";
import { HelpButton } from "@/components/help/Help";
import AccountMenu from "@/components/layout/AccountMenu";
import { BlurToggleButton } from "@/components/layout/BlurToggle";
import { BrandMark, Wordmark } from "@/components/layout/Brand";
import CommandPaletteHost, { SearchButton } from "@/components/layout/CommandPalette";
import CondensedBar from "@/components/layout/CondensedBar";
import { usePendingPath } from "@/components/layout/pendingPath";
import RatesNotice from "@/components/layout/RatesNotice";
import SectionIcon from "@/components/layout/SectionIcon";
import Sidebar from "@/components/layout/Sidebar";
import { getJson } from "@/lib/api";
import { msg } from "@/lib/i18n/layout";
import { SECTIONS, SAISIE, SETTINGS } from "@/lib/navigation";

const inSection = (path: string, href: string) => path === href || path.startsWith(href + "/");

// ≥ 1024 px : menu vertical (Sidebar). En dessous : barre du haut (marque, outils), onglets de la section et barre du bas.
export default function Nav() {
  const pending = usePendingPath();
  const current = usePathname();
  const pathname = pending ?? current ?? "";
  const [isAdmin, setIsAdmin] = useState(false);
  const onSaisie = inSection(pathname, "/input");
  const onSettings = inSection(pathname, "/parametres");
  const active = onSaisie ? SAISIE : onSettings ? SETTINGS : SECTIONS.find((s) => inSection(pathname, s.base ?? s.href));

  useEffect(() => {
    getJson("/api/admin/is-admin").then((d) => setIsAdmin(!!d.isAdmin)).catch(() => {});
  }, []);

  return (
    <>
      <CommandPaletteHost />
      <Sidebar pathname={pathname} onSaisie={onSaisie} isAdmin={isAdmin} />
      <header className="app-header glass">
        <CondensedBar />
        <div className="lg:hidden px-4 sm:px-6 h-14 flex items-center justify-between gap-3 border-b border-line">
          <Link href="/dashboard" className="flex items-center gap-2 min-w-0"><BrandMark size={26} /><Wordmark className="hidden min-[400px]:inline truncate" /></Link>
          <div className="flex items-center gap-2 shrink-0"><SearchButton /><HelpButton /><BlurToggleButton /><AccountMenu isAdmin={isAdmin} /></div>
        </div>
        <div className="lg:hidden empty:hidden px-4 sm:px-6 py-2 border-b border-line has-switch"><ViewSwitch path={pathname} wide /></div>
        {/* Sous-pages : onglets sur mobile ; sur ordinateur elles sont dans le menu, sauf celles des Paramètres */}
        {active?.tabs && (
          <nav aria-label={`Pages de ${active.label}`} className={clsx("shell-pad border-b border-line", !onSettings && "lg:hidden")}>
            <ul className="flex gap-1 overflow-x-auto no-scrollbar tabs-scroll">
              {active.tabs.map((t) => {
                const isActive = pathname === t.href;
                return (
                  <li key={t.href} className="shrink-0">
                    <Link href={t.href} aria-current={isActive ? "page" : undefined}
                      className={clsx("inline-block text-sm px-3 py-2.5 border-b-2 -mb-px transition-colors whitespace-nowrap",
                        isActive ? "border-accent text-ink font-medium" : "border-transparent text-gray-500 hover:text-gray-900")}>
                      {t.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
        <RatesNotice />
      </header>

      {/* Mobile : 3 sections + Saisie au centre, dans la zone du pouce */}
      <nav aria-label={msg("layout.nav.sections")} className="bottom-bar lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line pb-[env(safe-area-inset-bottom)]">
        <ul className="grid grid-cols-4 items-end">
          {[SECTIONS[0], SECTIONS[1], null, SECTIONS[2]].map((s) => { // ordre : Accueil, Patrimoine, +, Plan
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
