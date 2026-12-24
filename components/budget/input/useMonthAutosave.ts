// Auto-sauvegarde du mois : dès qu'une valeur surveillée change, enregistrement après une courte pause
// (900 ms, pas de bouton à cliquer). Jamais tant que le préremplissage n'est pas terminé ou si la lecture a échoué.
import { useEffect, useState } from "react";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * `save` est la fonction du rendu courant (elle lit les valeurs à jour) ; `watched` liste les valeurs
 * dont le changement relance le délai, dans un ordre fixe.
 */
export function useMonthAutosave(save: () => Promise<{ ok: true } | { ok: false; error: string }>, watched: unknown[], ready: boolean, loadError: string | null) {
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready || loadError) return;
    setSaveStatus("saving");
    const t = setTimeout(() => {
      save().then((out) => {
        setSaveStatus(out.ok ? "saved" : "error");
        setSaveError(out.ok ? null : out.error);
      });
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...watched, ready, loadError]);

  return { saveStatus, saveError };
}
