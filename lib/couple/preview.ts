"use client";
// Aperçu d'une fusion prévue. Un aperçu déjà prêt s'affiche tout de suite ; le serveur dit ensuite s'il a changé, au plus une fois
// par minute ou après une modification. Seul le tout premier se fait attendre.
import { errorOf, invalidateData, writeVersion } from "@/lib/api";
import { previewVersion, setPreviewVersion } from "@/lib/couple/client";

const LIMIT = 45_000; // au-delà, la page le dit et propose de réessayer
let last: { at: number; data: number } | null = null;
let running: Promise<void> | null = null;
/** Aperçu vérifié, refait si l'un des deux comptes a changé. */
export function refreshPreview(): Promise<void> {
  if (last && previewVersion() && Date.now() - last.at < 60_000 && last.data === writeVersion()) return Promise.resolve();
  return (running ??= prepare().finally(() => { running = null; }));
}
async function prepare(): Promise<void> {
  const stop = new AbortController(); const t = setTimeout(() => stop.abort(), LIMIT); const data = writeVersion();
  try {
    const r = await fetch("/api/couple/apercu", { method: "POST", signal: stop.signal }).catch(() => null);
    if (r?.status === 409) window.dispatchEvent(new Event("space-changed")); // fusion faite ou annulée entre-temps : AppShell relit le compte
    if (!r?.ok) throw new Error(stop.signal.aborted ? "Aperçu trop long à préparer" : await errorOf(r, "Aperçu indisponible"));
    const kept = data === writeVersion(); adoptPreview(((await r.json()) as { version: string }).version);
    last = kept ? { at: Date.now(), data: writeVersion() } : null; // modifié pendant la vérification : elle est à refaire
  } finally { clearTimeout(t); }
}
/** Autre aperçu que celui montré : rien de l'ancien n'est réaffiché. */
export function adoptPreview(version: string) { if (version === previewVersion()) return; invalidateData(); setPreviewVersion(version); }
/** Attendu par chaque lecture en aperçu (lib/api) : aucune ne part avant qu'il existe. */
export const previewReady = (): Promise<void> => (previewVersion() ? Promise.resolve() : refreshPreview());
