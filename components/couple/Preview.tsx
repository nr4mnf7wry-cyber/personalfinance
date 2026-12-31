"use client";
// Fusion prévue plus tard : le contenu de la page est l'aperçu à deux, en lecture. Le bandeau dit depuis quand, et ramène à son compte.
import { useCallback, useEffect, useState } from "react";
import { Rings } from "@/components/couple/Rings";
import Button from "@/components/ui/Button";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { chooseLens, useCouple } from "@/lib/couple/client";
import { ymLabel } from "@/lib/couple/period";
import { ensurePreview } from "@/lib/couple/preview";

export default function Preview({ children }: { children: React.ReactNode }) {
  const { from } = useCouple(); const [ready, setReady] = useState(false); const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => { setErr(null); ensurePreview().then(() => setReady(true)).catch((e: Error) => setErr(e.message)); }, []);
  useEffect(() => { load(); }, [load]);
  return (<>
    <div role="status" className="tax-ask is-ask mb-6"><Rings kind="both" size={20} /><p className="min-w-0 flex-1">Aperçu à deux{from && `, à partir de ${ymLabel(from)}`}</p><Button size="sm" onClick={() => chooseLens("own")}>Mon compte</Button></div>
    {err ? <ErrorState message={err} onRetry={load} /> : ready ? children : <PageSkeleton rows={5} />}
  </>);
}
