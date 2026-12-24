"use client";
// Erreur d'affichage d'une page : le cadre (navigation) reste utilisable, la page affiche ce qui a échoué
// (message technique, sans aucun montant) et propose de réessayer ou de recharger. Rien n'est envoyé ailleurs.
import { buttonClass } from "@/components/ui/Button";

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const detail = `${error.name}: ${error.message}`.replace(/\d[\d\s.,\u00a0\u202f]*\s?€/g, "… €").slice(0, 300);
  return (
    <div role="alert" className="space-y-3 border-t border-line pt-6">
      <h1 className="text-h1 text-ink">Cette page n&apos;a pas pu s&apos;afficher</h1>
      <p className="text-small text-muted">Le reste de l&apos;application reste utilisable. Si le problème revient, transmettez le détail ci-dessous.</p>
      <p className="text-small font-mono text-gray-700 break-words">{detail}{error.digest ? ` (réf. ${error.digest})` : ""}</p>
      <div className="flex gap-2">
        <button type="button" className={buttonClass("primary")} onClick={reset}>Réessayer</button>
        <button type="button" className={buttonClass()} onClick={() => location.reload()}>Recharger</button>
      </div>
    </div>
  );
}
