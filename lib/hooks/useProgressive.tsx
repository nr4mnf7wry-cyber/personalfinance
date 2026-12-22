"use client";
// Rendu progressif des longues listes : les `step` premières lignes tout de suite, la suite par paquets
// lorsque le bas de la liste approche de l'écran. Les totaux, tris et exports portent toujours sur
// la liste complète : seul l'affichage est découpé (aucun chiffre n'en dépend).
import { useEffect, useRef, useState } from "react";

export function useProgressive<T>(list: T[], step = 60) {
  const [count, setCount] = useState(step);
  const sentinel = useRef<HTMLElement | null>(null);
  const more = list.length > count;
  useEffect(() => {
    const el = sentinel.current; if (!el || !more || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setCount((c) => c + step); }, { rootMargin: "600px" });
    io.observe(el); return () => io.disconnect();
  }, [more, step, count]);
  return { visible: more ? list.slice(0, count) : list, more, remaining: list.length - count, showAll: () => setCount(list.length), sentinel };
}

/** Repère placé sous la liste ; bouton de secours (clavier, impression) pour tout afficher. */
export function MoreRows({ p, as: Tag = "div" }: { p: { more: boolean; remaining: number; showAll: () => void; sentinel: React.MutableRefObject<HTMLElement | null> }; as?: "div" | "li" | "tr" }) {
  if (!p.more) return null;
  const inner = <button type="button" onClick={p.showAll} className="text-small text-muted underline underline-offset-2 hover:text-ink py-2">Afficher les {p.remaining} lignes suivantes</button>;
  if (Tag === "tr") return <tr ref={p.sentinel as any}><td colSpan={99} className="text-center">{inner}</td></tr>;
  return <Tag ref={p.sentinel as any} className="text-center list-none">{inner}</Tag>;
}
