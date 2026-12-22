"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import PageHeader from "@/components/ui/PageHeader";
import { CONCEPTS, TOPICS, conceptById, type Concept } from "@/lib/help/concepts";
import { msg } from "@/lib/i18n/help";
import { indexOf, search } from "@/lib/search/fuzzy";

// Aide & définitions : toutes les explications de l'application, au même endroit, cherchables.
export default function HelpCenter() {
  const [q, setQ] = useState("");
  const index = useMemo(() => CONCEPTS.map((c) => indexOf(c, [c.title, c.short, ...c.body, ...(c.synonyms ?? [])])), []);
  const list: Concept[] = q.trim() ? search(index, q, 100) : CONCEPTS;
  const topics = Object.keys(TOPICS) as Concept["topic"][];
  return (
    <div className="max-w-3xl">
      <PageHeader title={msg("help.commandPalette.aide_definitions")} />
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={msg("help.helpCenter.chercher_une_definition_fr")} aria-label={msg("help.helpCenter.chercher_une_definition")}
        className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 bg-surface mb-8" />
      {topics.map((t) => {
        const items = list.filter((c) => c.topic === t);
        if (!items.length) return null;
        return (
          <section key={t} className="mb-10" aria-labelledby={`t-${t}`}>
            <h2 id={`t-${t}`} className="text-h3 text-ink mb-3">{TOPICS[t]}</h2>
            <div className="divide-y divide-line border-y border-line">
              {items.map((c) => (
                <article key={c.id} id={c.id} className="py-4 scroll-mt-28">
                  <h3 className="text-small font-semibold text-ink">{c.title}</h3>
                  <p className="text-small text-ink mt-1">{c.short}</p>
                  {c.body.map((b, i) => <p key={i} className="text-small text-muted mt-1">{b}</p>)}
                  {(c.related?.length ?? 0) > 0 && (
                    <p className="text-caption text-muted mt-2">Voir aussi : {c.related!.map((r, i) => <span key={r}>{i > 0 && " · "}<a href={`#${r}`} className="underline underline-offset-2">{conceptById(r)?.title}</a></span>)}</p>
                  )}
                  {c.pages[0] !== "/" && <Link href={c.pages[0]} className="text-caption text-accent-strong underline-offset-2 hover:underline mt-1 inline-block">{msg("help.helpCenter.ouvrir_la_page")}</Link>}
                </article>
              ))}
            </div>
          </section>
        );
      })}
      {list.length === 0 && <p className="text-small text-muted">{msg("help.helpCenter.aucune_definition_trouvee")}</p>}
    </div>
  );
}
