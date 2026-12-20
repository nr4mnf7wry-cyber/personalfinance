"use client";
import { useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import type { Insight } from "@/lib/insightsEngine";

const DOT = { action: "bg-negative", attention: "bg-accent", info: "bg-gray-400" };
const LABEL = { action: "Action", attention: "Attention", info: "Info" };

// Panneau discret : pas de fenêtres surgissantes. Les montants restent soumis au floutage.
export default function InsightsPanel({ insights, onAct, lastReview }: { insights: Insight[]; onAct: (i: Insight, a: "dismiss" | "snooze") => void; lastReview: { year: number; month: number } | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  if (insights.length === 0 && !lastReview) return null;
  const shown = all ? insights : insights.slice(0, 4);
  return (
    <section aria-label="Signaux" className="card">
      <div className="flex items-center justify-between px-5 pt-4 pb-2">
        <h2 className="text-sm font-semibold">Signaux {insights.length > 0 && <span className="text-muted font-normal">· {insights.length}</span>}</h2>
        <Link href="/parametres/signaux" className="text-xs text-muted hover:text-ink">Régler</Link>
      </div>
      <ul className="divide-y divide-line">
        {lastReview && (
          <li className="px-5 py-3 text-sm flex items-center justify-between gap-3">
            <span><span aria-hidden="true" className="inline-block w-1.5 h-1.5 rounded-full bg-ink mr-2 align-middle" />Revue de {MONTHS[lastReview.month - 1]} {lastReview.year} disponible.</span>
            <Link href={`/dashboard/revues?mois=${lastReview.year}-${String(lastReview.month).padStart(2, "0")}`} className="text-xs text-accent-strong hover:underline whitespace-nowrap">Lire →</Link>
          </li>
        )}
        {shown.map((i) => {
          const id = `${i.ruleKey}:${i.subjectKey}`;
          return (
            <li key={id} className="px-5 py-3">
              <div className="flex items-start gap-3">
                <span aria-hidden="true" className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${DOT[i.severity]}`} />
                <div className="flex-1 min-w-0">
                  <button className="text-sm text-left text-ink hover:underline underline-offset-2" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
                    <span className="sr-only">{LABEL[i.severity]} : </span>{i.title}
                  </button>
                  {open === id && (
                    <div className="mt-2 text-xs text-muted space-y-2">
                      <p>{i.explanation}</p>
                      <div className="flex flex-wrap items-center gap-1">
                        <Link href={i.href} className="text-accent-strong hover:underline mr-2">{i.linkLabel} →</Link>
                        <Button variant="ghost" onClick={() => onAct(i, "snooze")}>Reporter 7 jours</Button>
                        <Button variant="ghost" onClick={() => onAct(i, "dismiss")}>Ignorer</Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {insights.length > 4 && <button className="w-full text-xs text-muted hover:text-ink py-2 border-t border-line" onClick={() => setAll(!all)}>{all ? "Réduire" : `Voir les ${insights.length} signaux`}</button>}
    </section>
  );
}
