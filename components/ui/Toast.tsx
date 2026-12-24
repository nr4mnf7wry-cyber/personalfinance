"use client";

import clsx from "clsx";
import { createContext, useCallback, useContext, useRef, useState } from "react";

// Notifications éphémères dans l'application (jamais hors de l'application).
// Annoncées aux lecteurs d'écran (role=status, ou alert pour une erreur). Pas de montant dans le texte.
type Action = { label: string; onClick: () => void };
type Toast = { id: number; text: string; tone: "success" | "error" | "info"; action?: Action };
const Ctx = createContext<(text: string, tone?: Toast["tone"], action?: Action) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const next = useRef(1);
  const push = useCallback((text: string, tone: Toast["tone"] = "success", action?: Action) => {
    const id = next.current++;
    setList((l) => [...l.slice(-2), { id, text, tone, action }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), tone === "error" ? 7000 : action ? 6000 : 3500);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="fixed z-[60] bottom-20 sm:bottom-6 inset-x-0 flex flex-col items-center gap-2 pointer-events-none px-4">
        {list.map((t) => (
          <div key={t.id} role={t.tone === "error" ? "alert" : "status"}
            className={clsx("pointer-events-auto rounded-lg px-4 py-2.5 text-small shadow-elev-2 max-w-md",
              t.tone === "error" ? "bg-negative text-white" : "bg-ink text-surface")}>
            {t.tone === "success" && <span aria-hidden="true" className="mr-1.5">✓</span>}{t.text}
            {t.action && <button type="button" className="ml-3 underline underline-offset-2 font-medium" onClick={() => { t.action!.onClick(); setList((l) => l.filter((x) => x.id !== t.id)); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
