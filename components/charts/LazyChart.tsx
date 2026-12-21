"use client";
// Graphique différé : le conteneur garde sa hauteur dès le premier rendu (pas de décalage de mise en page),
// mais le graphique Recharts (coûteux) n'est dessiné que lorsqu'il approche de l'écran, pendant un moment
// libre du navigateur. Un seul long rendu bloquant est ainsi découpé en petits morceaux.
import { useEffect, useRef, useState, type ReactElement } from "react";
import { ResponsiveContainer } from "recharts";

type Props = { width?: number | `${number}%`; height: number | `${number}%`; children: ReactElement };
const idle = (cb: () => void) => (typeof window !== "undefined" && "requestIdleCallback" in window
  ? (window as any).requestIdleCallback(cb, { timeout: 400 }) : setTimeout(cb, 1));

export default function LazyChart({ width = "100%", height, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setShow(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); idle(() => setShow(true)); } }, { rootMargin: "200px" });
    io.observe(el); return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ width, height }} aria-hidden={show ? undefined : true}>
      {show ? <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer> : null}
    </div>
  );
}
