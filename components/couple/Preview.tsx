"use client";
// Fusion prévue plus tard : le contenu de la page est l'aperçu à deux, en lecture. Le bandeau dit depuis quand, et ramène à son compte.
// Un aperçu déjà prêt est montré tout de suite ; s'il a changé, il est remplacé dès que le nouveau est prêt.
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useEffect, useState } from "react";
import { Rings } from "@/components/couple/Rings";
import Button from "@/components/ui/Button";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { chooseLens, useCouple } from "@/lib/couple/client";
import { ymLabel } from "@/lib/couple/period";
import { refreshPreview } from "@/lib/couple/preview";

export default function Preview({ children }: { children: React.ReactNode }) {
  const { from, pending } = useCouple(); const version = pending?.preview ?? null; const path = usePathname();
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    let live = true; setErr(null); const slow = setTimeout(() => { if (live) setBusy(true); }, 600); // une vérification rapide ne s'annonce pas
    refreshPreview().catch((e: Error) => { if (live) setErr(e.message); }).finally(() => { clearTimeout(slow); if (live) setBusy(false); });
    return () => { live = false; clearTimeout(slow); };
  }, []);
  useEffect(() => load(), [load, path, version]);
  return (<>
    <div role="status" className="tax-ask is-ask mb-6" aria-busy={busy || undefined}><span className={busy ? "animate-pulse" : undefined}><Rings kind="both" size={20} /></span>
      <p className="min-w-0 flex-1">{version ? <>Aperçu à deux{from && `, à partir de ${ymLabel(from)}`}</> : err ? "Aperçu à deux" : "Aperçu à deux, en préparation"}{busy && version && <span className="sr-only">, mise à jour</span>}
        {version && err && <span className="block text-small text-warning">Pas à jour. <button type="button" className="underline underline-offset-2" onClick={load}>Réessayer</button></span>}</p>
      <Button size="sm" onClick={() => chooseLens("own")}>Mon compte</Button></div>
    {version ? <Fragment key={version}>{children}</Fragment> : err ? <ErrorState message={err} onRetry={load} /> : <PageSkeleton rows={5} />}
  </>);
}
