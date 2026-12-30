"use client";
// Menu vertical (écrans ≥ 1024 px) : Vue d'ensemble, Patrimoine, Plan et leurs sous-pages, toujours visibles.
// Un seul repère or glisse vers la page active. Réduit (bouton « Réduire »), le menu devient une bande d'icônes qui
// s'ouvre par-dessus la page au survol ou au clavier : la page garde toute la largeur. L'ouverture est un état (et non
// :hover / :focus-within) : juste après « Réduire », la souris et le focus sont encore sur le menu, il doit se fermer.
import clsx from "clsx";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import ViewSwitch from "@/components/couple/ViewSwitch";
import { HelpButton } from "@/components/help/Help";
import AccountMenu from "@/components/layout/AccountMenu";
import { BlurToggleButton } from "@/components/layout/BlurToggle";
import { BrandMark, Wordmark } from "@/components/layout/Brand";
import { SearchButton } from "@/components/layout/CommandPalette";
import SectionIcon from "@/components/layout/SectionIcon";
import { msg } from "@/lib/i18n/layout";
import { SECTIONS } from "@/lib/navigation";
import { RAIL_KEY } from "@/lib/themeScript";

const inSection = (path: string, href: string) => path === href || path.startsWith(href + "/");
const useIsoLayout = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function Sidebar({ pathname, onSaisie, isAdmin }: { pathname: string; onSaisie: boolean; isAdmin: boolean }) {
  const list = useRef<HTMLUListElement>(null);
  const [mark, setMark] = useState<{ y: number; h: number } | null>(null);
  const [rail, setRail] = useState(false);
  const [peek, setPeek] = useState(false);
  useEffect(() => { setRail(document.documentElement.classList.contains("side-rail")); }, []);
  const toggle = () => {
    document.documentElement.classList.toggle("side-rail", !rail);
    try { localStorage.setItem(RAIL_KEY, rail ? "0" : "1"); } catch { /* stockage indisponible */ }
    setRail(!rail); setPeek(false);
  };
  // Tactile : pas de survol — la bande s'ouvre au toucher et se referme en touchant la page ou en changeant de page
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!peek) return;
    const out = (e: PointerEvent) => { if (!panel.current?.contains(e.target as Node)) setPeek(false); };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [peek]);
  useEffect(() => { if (matchMedia("(hover: none)").matches) setPeek(false); }, [pathname]);
  // Position du repère : le lien actif le plus précis (sous-page, sinon section)
  useIsoLayout(() => {
    const el = Array.from(list.current?.querySelectorAll<HTMLElement>("a[aria-current]") ?? []).pop();
    if (!el) { setMark(null); return; }
    setMark({ y: el.offsetTop, h: el.offsetHeight });
  }, [pathname, onSaisie]);

  return (
    <aside className="side on-navy hidden lg:block" aria-label="Menu">
      <div ref={panel} className={clsx("side-panel", peek && "is-peek")}
        onPointerEnter={() => setPeek(true)} onPointerLeave={(e) => { if (e.pointerType !== "touch") setPeek(false); }}
        onFocus={(e) => { if (e.target.matches(":focus-visible")) setPeek(true); }}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.matches(":hover")) setPeek(false); }}>
        <Link href="/dashboard" className="side-brand" aria-label="Accueil"><BrandMark /><Wordmark className="side-label" /></Link>
        <ViewSwitch path={pathname} />
        <Link href="/input?ajouter=1" aria-current={onSaisie ? "page" : undefined} className="side-cta press">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" className="shrink-0"><path d="M12 5v14M5 12h14" /></svg>
          <span className="side-label">{msg("layout.nav.saisie")}</span>
        </Link>
        <nav aria-label={msg("layout.nav.navigation_principale")} className="side-nav no-scrollbar">
          <ul ref={list} className="relative">
            {mark && <li aria-hidden="true" className="side-mark" style={{ transform: `translateY(${mark.y}px)`, height: mark.h }} />}
            {SECTIONS.map((s) => {
              const on = !onSaisie && inSection(pathname, s.base ?? s.href);
              const tabOn = s.tabs?.find((t) => t.href === pathname);
              return (
                <li key={s.href} className="side-section">
                  <Link href={s.href} aria-current={on && !tabOn ? "page" : undefined} className={clsx("side-link", on && "is-on")}>
                    <SectionIcon href={s.href} /><span className="side-label">{s.label}</span>
                  </Link>
                  {s.tabs && (
                    <ul>
                      {s.tabs.map((t) => (
                        <li key={t.href}>
                          <Link href={t.href} aria-current={!onSaisie && pathname === t.href ? "page" : undefined} className={clsx("side-sub", !onSaisie && pathname === t.href && "is-on")}>
                            <span className="side-dot" aria-hidden="true" /><span className="side-label">{t.label}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="side-foot">
          <SearchButton wide />
          <div className="flex items-center gap-2">
            <AccountMenu isAdmin={isAdmin} up />
            <span className="side-label flex items-center gap-2"><HelpButton /><BlurToggleButton />
              <button type="button" onClick={toggle} aria-pressed={rail} aria-label={rail ? "Garder le menu ouvert" : "Réduire le menu"} title={rail ? "Garder le menu ouvert" : "Réduire le menu"}
                className="press w-9 h-9 rounded-lg border border-gray-300 hover:bg-gray-50 flex items-center justify-center text-gray-600">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={rail ? "M5 5v14M10 12h10M16 8l4 4-4 4" : "M5 5v14M20 12H10M14 8l-4 4 4 4"} /></svg>
              </button>
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}
