"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { BlurProvider } from "@/components/layout/BlurToggle";
import Nav from "@/components/layout/Nav";
import PageHeader from "@/components/ui/PageHeader";
import { reducedMotion, useRevealAll } from "@/lib/hooks/useReveal";

// Gabarit commun des pages connectées : navigation + zone de contenu (+ en-tête optionnel).
// Gère aussi le mouvement commun : en-tête condensé au défilement, apparitions des sections,
// transitions de page (View Transitions API quand elle existe, sinon passage instantané).
export default function AppShell({ title, subtitle, children }: { title?: string; subtitle?: string; children: React.ReactNode }) {
  const main = useRef<HTMLElement>(null);
  const path = usePathname();
  const router = useRouter();
  useRevealAll(main, [path]);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => document.documentElement.classList.toggle("is-condensed", window.scrollY > 72)); };
    window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(raf); };
  }, []);
  useEffect(() => {
    const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => unknown };
    if (!doc.startViewTransition) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest("a");
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target || reducedMotion()) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      e.preventDefault();
      doc.startViewTransition!(() => new Promise<void>((resolve) => {
        const from = location.pathname; router.push(url.pathname + url.search + url.hash);
        const t0 = performance.now();
        const wait = () => (location.pathname !== from || performance.now() - t0 > 600 ? requestAnimationFrame(() => resolve()) : requestAnimationFrame(wait));
        wait();
      }));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);
  return (
    <BlurProvider>
      <Nav />
      <main ref={main} id="main" className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 sm:pb-10">
        {title && <PageHeader title={title} subtitle={subtitle} />}
        {children}
      </main>
    </BlurProvider>
  );
}
