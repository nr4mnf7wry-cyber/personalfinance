"use client";

// Boîte de confirmation accessible (remplace window.confirm) :
// focus piégé dans la boîte, Échap pour annuler, focus restauré à la fermeture.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import { msg } from "@/lib/i18n/ui";

type ConfirmOptions = { title: string; message?: string; confirmLabel?: string; danger?: boolean };
type ConfirmFn = (o: ConfirmOptions) => Promise<boolean>;

const Ctx = createContext<ConfirmFn>(async () => false);
export const useConfirm = () => useContext(Ctx);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback<ConfirmFn>((o) => new Promise((resolve) => setState({ ...o, resolve })), []);
  const close = (v: boolean) => { state?.resolve(v); setState(null); };
  return (
    <Ctx.Provider value={confirm}>
      {children}
      {state && <ConfirmDialog {...state} onClose={close} />}
    </Ctx.Provider>
  );
}

function ConfirmDialog({ title, message, confirmLabel = "Confirmer", danger, onClose }: ConfirmOptions & { onClose: (v: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { e.preventDefault(); onClose(false); }
      if (e.key === "Tab" && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>("button");
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); previous?.focus(); };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-ink/30 dimmer" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(false); }}>
      <div ref={ref} role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" aria-describedby={message ? "dlg-msg" : undefined}
        className="pop-in w-full max-w-md bg-surface rounded-xl border border-line shadow-elev-2 p-6">
        <h2 id="dlg-title" className="text-base font-semibold text-ink">{title}</h2>
        {message && <p id="dlg-msg" className="text-sm text-muted mt-2">{message}</p>}
        <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button ref={cancelRef} variant="secondary" size="md" onClick={() => onClose(false)}>{msg("ui.debtsClient.annuler")}</Button>
          <Button variant={danger ? "danger" : "primary"} size="md" onClick={() => onClose(true)}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}
