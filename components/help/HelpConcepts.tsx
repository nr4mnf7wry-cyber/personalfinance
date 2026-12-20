"use client";

import Link from "next/link";
import { conceptsForPath } from "@/lib/help/concepts";
import { msg } from "@/lib/i18n/help";

// Définitions utiles à la page courante (chargées à l'ouverture du panneau d'aide).
export default function HelpConcepts({ path, onNavigate }: { path: string; onNavigate: () => void }) {
  const concepts = conceptsForPath(path);
  return (
    <>
      {concepts.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-small font-semibold text-ink">{msg("help.help.definitions")}</h3>
          {concepts.map((c) => (
            <details key={c.id}>
              <summary className="cursor-pointer text-small text-ink">{c.title}</summary>
              <p className="text-small text-muted mt-1">{c.short}</p>
              {c.body.map((b, i) => <p key={i} className="text-small text-muted mt-1">{b}</p>)}
              <Link href={`/aide#${c.id}`} onClick={onNavigate} className="text-caption text-accent-strong underline-offset-2 hover:underline">{msg("help.help.ouvrir_dans_aide_definitions")}</Link>
            </details>
          ))}
        </section>
      )}
      <Link href="/aide" onClick={onNavigate} className="text-small text-accent-strong underline-offset-2 hover:underline">{msg("help.help.toutes_les_definitions")}</Link>
    </>
  );
}
