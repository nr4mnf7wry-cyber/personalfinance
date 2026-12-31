"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Preview from "@/components/couple/Preview";
import ViewSwitch from "@/components/couple/ViewSwitch";
import { BlurProvider } from "@/components/layout/BlurToggle";
import Nav from "@/components/layout/Nav";
import { PendingPath } from "@/components/layout/pendingPath";
import { PageSkeleton } from "@/components/ui/States";
import { invalidateData } from "@/lib/api";
import { activeView, applyCouple, scopeOf, setViewPath, useCouple } from "@/lib/couple/client";
import { refreshPreview } from "@/lib/couple/preview";
import { reducedMotion, useRevealAll } from "@/lib/hooks/useReveal";
import { preloadRouteData } from "@/lib/routeData";

// Gabarit commun des pages connectées : navigation + zone de contenu (+ en-tête optionnel).
// Gère aussi le mouvement commun : en-tête condensé au défilement, apparitions des sections,
// transitions de page (View Transitions API quand elle existe, sinon passage instantané).
const SKELETON_AFTER = 40; // ms : en dessous, la nouvelle page arrive directement (pas de squelette clignotant)

export default function AppShell({ children }: { children: React.ReactNode }) {
  const main = useRef<HTMLElement>(null);
  const path = usePathname();
  const router = useRouter();
  // Compte à deux : la vue de la page (ensemble, un prénom, ou fixe) est connue avant le rendu du contenu ; en changer
  // remonte la page, qui relit ses données pour cette vue.
  setViewPath(path ?? "/");
  const { couple, preview } = useCouple(); const shown = `${couple?.spaceId ?? ""}|${couple ? activeView(path ?? "/") ?? "" : ""}`;
  useEffect(() => {
    let busy = false, at = 0, tries = 0; let later: ReturnType<typeof setTimeout> | undefined;
    const read = () => { if (busy) return; busy = true; at = Date.now(); clearTimeout(later); fetch("/api/couple").then((r) => (r.ok ? r.json() : Promise.reject())).then((c) => { if (applyCouple(c)) invalidateData();
      // Fusion du jour en cours sur un autre appareil, ou à réessayer ; aperçu d'une fusion prévue : préparé avant qu'on l'ouvre
      if (c.household?.due) { if (tries++ < 5) later = setTimeout(read, 3_000); } else if (c.household?.confirmed && !c.household.preview) later = setTimeout(() => { refreshPreview().catch(() => {}); }, 1_500); }).catch(() => {}).finally(() => { busy = false; }); };
    // Page laissée ouverte : l'autre membre a pu accepter ou séparer entre-temps → relu au retour sur l'onglet
    const back = () => { if (document.visibilityState === "visible" && Date.now() - at > 15_000) read(); };
    read(); window.addEventListener("space-changed", read); document.addEventListener("visibilitychange", back);
    return () => { clearTimeout(later); window.removeEventListener("space-changed", read); document.removeEventListener("visibilitychange", back); };
  }, []);
  const consulting = preview || (!!couple && scopeOf(path ?? "/") === "choice" && !!activeView(path ?? "/"));
  useEffect(() => { document.documentElement.classList.toggle("is-consulting", consulting); return () => document.documentElement.classList.remove("is-consulting"); }, [consulting]);
  useRevealAll(main, [path, shown]);
  useEffect(() => {
    // En-tête condensé au-delà de 72 px : observé par un repère invisible plutôt qu'à chaque défilement.
    const mark = document.createElement("div");
    mark.setAttribute("aria-hidden", "true");
    mark.style.cssText = "position:absolute;top:72px;left:0;width:1px;height:1px;pointer-events:none";
    document.body.appendChild(mark);
    const io = new IntersectionObserver(([e]) => document.documentElement.classList.toggle("is-condensed", !e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(mark);
    return () => { io.disconnect(); mark.remove(); };
  }, []);
  // Transition de page. Au clic : l'onglet visé s'allume tout de suite ; si la nouvelle page n'est pas montée
  // en SKELETON_AFTER (40 ms), la zone de contenu montre un squelette. La transition (View Transitions API) ne dure donc jamais plus
  // que ce délai et n'attend aucune donnée : le contenu arrive ensuite.
  // Pas de requestAnimationFrame ici : le navigateur ne peint aucune image pendant la capture d'une transition,
  // l'attendre bloquait l'écran jusqu'au délai maximal (≈ 4 s, voir le diagnostic de navigation).
  const [target, setTarget] = useState<string | null>(null);
  const [skeleton, setSkeleton] = useState(false);
  const settle = useRef<(() => void) | null>(null);
  const targetHref = useRef<string | null>(null);
  const first = useRef(true);
  useEffect(() => {
    const viaVT = settle.current != null;
    settle.current?.(); settle.current = null; setTarget(null); setSkeleton(false);
    document.documentElement.classList.remove("is-navigating");
    if (first.current) { first.current = false; return; }
    if (!viaVT && !reducedMotion()) main.current?.animate([{ opacity: 0.4, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "ease-out" });
  }, [path]);
  useEffect(() => {
    if (!target) return;
    const t = setTimeout(() => setSkeleton(true), SKELETON_AFTER);
    // Navigation bloquée (version du site changée entre-temps, réponse perdue…) : plutôt que de revenir en silence à
    // la page précédente, on charge la page demandée normalement.
    const giveUp = setTimeout(() => { if (targetHref.current && location.pathname !== target) location.assign(targetHref.current); else { setTarget(null); setSkeleton(false); } }, 6_000);
    return () => { clearTimeout(t); clearTimeout(giveUp); };
  }, [target]);
  useEffect(() => {
    const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => unknown };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest("a");
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname || url.pathname.startsWith("/api")) return;
      targetHref.current = url.pathname + url.search + url.hash;
      document.documentElement.classList.add("is-navigating");
      // Écrans tactiles (mobiles) : pas de capture de transition (trop coûteuse sur un processeur lent) ; l'onglet
      // s'allume à l'image suivante et le contenu apparaît en fondu (opacité seule). Le lien navigue lui-même.
      if (!doc.startViewTransition || reducedMotion() || matchMedia("(pointer: coarse)").matches) { flushSync(() => setTarget(url.pathname)); return; }
      e.preventDefault();
      doc.startViewTransition!(() => new Promise<void>((resolve) => {
        const t = setTimeout(() => { settle.current = null; flushSync(() => { setTarget(url.pathname); setSkeleton(true); }); resolve(); }, SKELETON_AFTER);
        settle.current = () => { clearTimeout(t); resolve(); };
        flushSync(() => setTarget(url.pathname));
        router.push(url.pathname + url.search + url.hash);
      }));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);
  // Préchargement au survol, au focus ou au toucher d'un lien interne (une fois par adresse) : le code et la
  // structure de la page suivante sont prêts avant le clic. Les liens visibles sont déjà préchargés par Next.
  useEffect(() => {
    const done = new Set<string>();
    const warm = (e: Event) => {
      const a = (e.target as Element | null)?.closest?.("a[href^='/']") as HTMLAnchorElement | null;
      if (!a || a.target) return;
      const href = a.getAttribute("href")!.split("#")[0];
      if (!href || done.has(href) || href.startsWith("/api")) return;
      done.add(href);
      router.prefetch(href, { kind: "full" as any });
      preloadRouteData(href.split("?")[0]);
    };
    const opts = { capture: true, passive: true } as const;
    document.addEventListener("pointerover", warm, opts); document.addEventListener("focusin", warm, opts); document.addEventListener("touchstart", warm, opts);
    return () => { document.removeEventListener("pointerover", warm, opts); document.removeEventListener("focusin", warm, opts); document.removeEventListener("touchstart", warm, opts); };
  }, [router]);

  return (
    <BlurProvider>
      <div className="shell">
      <PendingPath.Provider value={target}>
        <Nav />
      </PendingPath.Provider>
      <main ref={main} id="main" aria-busy={skeleton || undefined} className="shell-pad py-6 lg:py-9 pb-24 lg:pb-12">
        {/* Mobile : compte affiché, en haut de la page (il défile avec elle) ; sur ordinateur il est dans le menu */}
        <div className="lg:hidden empty:hidden mb-6"><ViewSwitch path={target ?? path ?? "/"} wide /></div>
        {/* L'ancienne page reste montée mais masquée pendant le chargement : rien à démonter avant l'arrivée de la suivante */}
        <div key={shown} hidden={skeleton}>{preview ? <Preview>{children}</Preview> : children}</div>
        {skeleton && <div><span className="sr-only">Chargement…</span><PageSkeleton rows={4} /></div>}
      </main>
      </div>
    </BlurProvider>
  );
}
