"use client";

import Link from "next/link";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePreferences } from "@/lib/usePreferences";
import { useInsightsAndReview } from "@/lib/useInsightsAndReview";
import type { Insight, Severity } from "@/lib/insightsEngine";
import { RULES } from "@/lib/insightsEngine";
import PageHeader from "@/components/ui/PageHeader";
import Button from "@/components/ui/Button";
import { PageSkeleton } from "@/components/ui/States";
import { formatDate } from "@/lib/format";

const GROUPS: { key: Severity; title: string; hint: string; dot: string }[] = [
  { key: "action", title: "À traiter", hint: "Une action de votre part change le résultat.", dot: "bg-negative" },
  { key: "attention", title: "À surveiller", hint: "Rien d'urgent, mais à garder à l'œil.", dot: "bg-accent" },
  { key: "info", title: "Pour information", hint: "", dot: "bg-gray-400" },
];

// Page « Signaux » : tous les signaux actifs, groupés par importance, et ceux que vous avez
// ignorés ou reportés (réactivables). Règles déterministes et explicables, rien d'automatique hors de l'app.
export default function InsightsClient() {
  const s = useWealthSnapshot();
  const { prefs, ready } = usePreferences();
  const { insights, hidden, ready: done, act, reset } = useInsightsAndReview(s, prefs, ready);

  if (!done) return <PageSkeleton rows={4} />;

  return (
    <div className="max-w-3xl">
      <PageHeader title="Signaux" subtitle="Ce qui mérite votre attention, et pourquoi">
        <Link href="/parametres/signaux" className="text-sm text-accent-strong hover:underline">Régler les seuils</Link>
      </PageHeader>

      {insights.length === 0 ? (
        <div className="border-y border-line py-10 text-center">
          <p className="text-h3 text-ink">Rien à signaler</p>
          <p className="text-small text-muted mt-1">Budgets tenus, prix à jour et saisie complète selon vos règles actuelles.</p>
        </div>
      ) : (
        <div className="space-y-10">
          {GROUPS.map((g) => {
            const items = insights.filter((i) => i.severity === g.key);
            if (!items.length) return null;
            return (
              <section key={g.key} aria-labelledby={`grp-${g.key}`}>
                <h2 id={`grp-${g.key}`} className="text-h3 text-ink flex items-center gap-2">
                  <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${g.dot}`} />{g.title}
                  <span className="text-muted font-normal">· {items.length}</span>
                </h2>
                {g.hint && <p className="text-small text-muted mt-0.5">{g.hint}</p>}
                <ul className="mt-3 divide-y divide-line border-y border-line">
                  {items.map((i) => <Row key={`${i.ruleKey}:${i.subjectKey}`} i={i} onAct={act} />)}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {hidden.length > 0 && (
        <details className="mt-12">
          <summary className="text-small text-muted cursor-pointer hover:text-ink">Ignorés ou reportés · {hidden.length}</summary>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {hidden.map((i) => (
              <li key={`${i.ruleKey}:${i.subjectKey}`} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-body text-ink">{i.title}</p>
                  <p className="text-caption text-muted">
                    {RULES[i.ruleKey]?.label ?? i.ruleKey} · {i.state?.status === "snoozed" && i.state.snoozedUntil ? `reporté jusqu'au ${formatDate(i.state.snoozedUntil)}` : "ignoré"}
                  </p>
                </div>
                <Button variant="ghost" onClick={() => reset(i)}>Réactiver</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Row({ i, onAct }: { i: Insight; onAct: (i: Insight, a: "dismiss" | "snooze") => void }) {
  return (
    <li className="py-4">
      <p className="text-body font-medium text-ink">{i.title}</p>
      <p className="text-small text-muted mt-1">{i.explanation}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <Link href={i.href} className="text-small text-accent-strong hover:underline mr-3">{i.linkLabel} →</Link>
        <Button variant="ghost" onClick={() => onAct(i, "snooze")}>Reporter 7 jours</Button>
        <Button variant="ghost" onClick={() => onAct(i, "dismiss")}>Ignorer</Button>
      </div>
    </li>
  );
}
