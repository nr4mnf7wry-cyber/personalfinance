"use client";
// Apparitions au défilement : UNE implémentation pour toute l'application.
//  - useReveal(ref) : un élément (graphique, bloc) devient « visible » une seule fois.
//  - useRevealAll(ref) : toutes les sections d'un conteneur, avec un léger décalage entre voisines.
// Respecte « Réduire les animations » (système ou réglage) : tout est visible immédiatement.
import { useEffect, useState, type RefObject } from "react";

export const reducedMotion = () =>
  typeof window !== "undefined" && (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("reduce-motion"));

function observe(els: Element[], onVisible: (el: Element) => void) {
  if (reducedMotion() || typeof IntersectionObserver === "undefined") { els.forEach(onVisible); return () => {}; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { onVisible(e.target); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
  els.forEach((el) => io.observe(el));
  return () => io.disconnect();
}

export function useReveal(ref: RefObject<Element>) {
  const [visible, setVisible] = useState(false);
  useEffect(() => { const el = ref.current; if (!el) return; return observe([el], () => setVisible(true)); }, [ref]);
  return visible;
}

const SELECTOR = ":scope > section, :scope > div > section, :scope .card, :scope figure";
export function useRevealAll(ref: RefObject<HTMLElement>, deps: unknown[] = []) {
  useEffect(() => {
    const root = ref.current; if (!root) return;
    let cleanup = () => {};
    const scan = () => {
      const all = Array.from(root.querySelectorAll(SELECTOR)).filter((el) => !el.classList.contains("reveal") && !el.closest(".reveal, [data-no-reveal]"));
      const els = all.filter((el) => !all.some((o) => o !== el && o.contains(el))); // le plus haut niveau seulement
      if (!els.length) return;
      const vh = window.innerHeight;
      els.forEach((el) => {
        if (el.getBoundingClientRect().top < vh * 0.9) return; // déjà à l'écran : pas d'animation (lecture immédiate)
        const sibs = el.parentElement ? Array.from(el.parentElement.children) : [];
        (el as HTMLElement).style.setProperty("--i", String(Math.min(sibs.indexOf(el), 6)));
        el.classList.add("reveal");
      });
      cleanup = observe(els.filter((el) => el.classList.contains("reveal")), (el) => el.classList.add("is-visible"));
    };
    const id = window.setTimeout(scan, 50);
    return () => { window.clearTimeout(id); cleanup(); };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
