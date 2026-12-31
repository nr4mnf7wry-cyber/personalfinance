"use client";
// Aperçu d'une fusion prévue : préparé par le serveur avant le premier affichage, puis revu au plus une fois par minute ou
// après une modification.
import { errorOf, getDataVersion, invalidateData, sendJson } from "@/lib/api";

let last: { at: number; data: number; version: string } | null = null;
let running: Promise<void> | null = null;
/** Attendu par chaque lecture en aperçu (lib/api) : aucune ne part avant que la copie soit à jour. */
export function ensurePreview(): Promise<void> {
  if (last && Date.now() - last.at < 60_000 && last.data === getDataVersion()) return Promise.resolve();
  return (running ??= prepare().finally(() => { running = null; }));
}
async function prepare(): Promise<void> {
  const r = await sendJson("/api/couple/apercu", "POST").catch(() => null); if (!r?.ok) throw new Error(await errorOf(r, "Aperçu indisponible"));
  const { version } = (await r.json()) as { version: string }; if (version !== last?.version) invalidateData(); // l'un des deux comptes a changé : rien de l'ancien aperçu n'est réaffiché
  last = { at: Date.now(), data: getDataVersion(), version };
}
/** L'aperçu est prêt pour les données actuelles (préchargement d'une page au survol). */
export const previewReady = () => !!last && last.data === getDataVersion();
