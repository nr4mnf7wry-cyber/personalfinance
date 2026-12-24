"use client";
// Glisser-déposer sans dépendance (événements pointeur) : une pastille ou un poste de la liste se soulève,
// les jours valides s'éclairent, la cible survolée est marquée, le dépôt « s'aimante » au jour.
// Cibles : [data-drop-day="AAAA-MM-JJ"] (un jour) et [data-drop-list] (retour dans la liste = à planifier).
// Toujours une alternative clavier / clic (Planifier → choisir un jour), décrite dans Planner.tsx.
import { useCallback, useEffect, useRef, useState } from "react";

export type DropTarget = { kind: "day"; date: string; el: HTMLElement } | { kind: "list"; el: HTMLElement } | null;
export type DragState = { keys: string[]; label: string; x: number; y: number; target: DropTarget } | null;

const THRESHOLD = 5;
function targetAt(x: number, y: number): DropTarget {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const day = el?.closest("[data-drop-day]") as HTMLElement | null;
  if (day) return { kind: "day", date: day.dataset.dropDay!, el: day };
  const list = el?.closest("[data-drop-list]") as HTMLElement | null;
  return list ? { kind: "list", el: list } : null;
}

export function useDragDrop(onDrop: (keys: string[], target: NonNullable<DropTarget>, at: { x: number; y: number }) => void) {
  const [drag, setDrag] = useState<DragState>(null);
  const start = useRef<{ x: number; y: number; keys: string[]; label: string; id: number; el: HTMLElement } | null>(null);
  const live = useRef<DragState>(null);
  const dropRef = useRef(onDrop); dropRef.current = onDrop;

  const set = (d: DragState) => { live.current = d; setDrag(d); };
  const clearHover = () => document.querySelectorAll(".is-drop-hover").forEach((n) => n.classList.remove("is-drop-hover"));

  useEffect(() => {
    if (!drag) return;
    document.documentElement.classList.add("is-dragging");
    return () => { document.documentElement.classList.remove("is-dragging"); clearHover(); };
  }, [!!drag]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMove = useCallback((e: PointerEvent) => {
    const s = start.current; if (!s || e.pointerId !== s.id) return;
    if (!live.current) {
      if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < THRESHOLD) return;
      s.el.setPointerCapture?.(e.pointerId);
    }
    const t = targetAt(e.clientX, e.clientY);
    if (t?.el !== live.current?.target?.el) { clearHover(); t?.el.classList.add("is-drop-hover"); }
    set({ keys: s.keys, label: s.label, x: e.clientX, y: e.clientY, target: t });
  }, []);
  const end = useCallback((e: PointerEvent) => {
    const s = start.current; if (!s || e.pointerId !== s.id) return;
    start.current = null;
    window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end);
    const d = live.current; set(null);
    if (d && e.type === "pointerup" && d.target) {
      // le clic qui suit le dépôt ne doit pas ouvrir la saisie rapide
      const stop = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener("click", stop, { capture: true, once: true }); setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
      d.target.el.classList.add("day-pop"); setTimeout(() => d.target?.el.classList.remove("day-pop"), 400);
      dropRef.current(d.keys, d.target, { x: d.x, y: d.y });
    }
  }, [onMove]);

  /** À brancher sur onPointerDown de l'élément déplaçable. */
  const begin = useCallback((e: React.PointerEvent, keys: string[], label: string) => {
    if (e.button !== 0 || e.pointerType === "touch") return; // tactile : on utilise « Planifier » (pas de glisser au doigt qui gênerait le défilement)
    start.current = { x: e.clientX, y: e.clientY, keys, label, id: e.pointerId, el: e.currentTarget as HTMLElement };
    window.addEventListener("pointermove", onMove); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
  }, [onMove, end]);

  return { drag, begin };
}
