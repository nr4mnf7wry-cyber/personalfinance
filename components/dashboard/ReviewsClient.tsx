"use client";
import { useEffect, useState } from "react";
import { Note } from "@/components/help/Help";
import Button from "@/components/ui/Button";
import PageHeader from "@/components/ui/PageHeader";
import { PageSkeleton, EmptyState } from "@/components/ui/States";
import { getJson, sendJson } from "@/lib/api";
import { buildMonthlyReview, isMonthComplete, MonthlyReviewContent } from "@/lib/finance/monthlyReview";
import { formatDate } from "@/lib/format";
import { useGoalsDataFrom } from "@/lib/hooks/useGoalsData";
import { reviewGoals, reviewInputFor } from "@/lib/hooks/useInsightsAndReview";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/dashboard";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
type Row = { id: string; year: number; month: number; version: number; content: MonthlyReviewContent; updatedAt: string };

export default function ReviewsClient() {
  const s = useWealthSnapshot();
  const gd = useGoalsDataFrom(s);
  const { prefs, ready } = usePreferences();
  const [list, setList] = useState<Row[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [showTrace, setShowTrace] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const load = () => getJson("/api/reviews", []).then((l: Row[]) => {
    setList(l);
    const q = new URLSearchParams(window.location.search).get("mois");
    setSel((cur) => cur ?? (q ? l.find((x) => `${x.year}-${String(x.month).padStart(2, "0")}` === q)?.id ?? null : null) ?? l[0]?.id ?? null);
  });
  useEffect(() => { load(); }, []);

  async function regenerate(r: Row) {
    const t = s.monthTotals.find((m: any) => m.year === r.year && m.month === r.month);
    if (!isMonthComplete(t, r.year, r.month, new Date())) { setNotice("Mois incomplet : impossible de régénérer."); return; }
    const content = buildMonthlyReview(reviewInputFor(s, prefs, reviewGoals(gd.plans), r.year, r.month, new Date()));
    const res = await sendJson("/api/reviews", "POST", { year: r.year, month: r.month, content, replace: true });
    setNotice(res.ok ? "Revue recalculée avec les données actuelles (nouvelle version)." : "Échec du recalcul.");
    load();
  }

  if (!list || s.loading || !ready) return <PageSkeleton />;
  const cur = list.find((x) => x.id === sel);
  return (
    <div>
      <PageHeader title={msg("dashboard.reviewsClient.revues_mensuelles")} />
      {list.length === 0 ? <EmptyState title={msg("dashboard.reviewsClient.aucune_revue_pour_l")} hint={msg("dashboard.reviewsClient.la_revue_d_un")} /> : (
        <div className="grid lg:grid-cols-[220px_minmax(0,1fr)] gap-6 items-start">
          <nav aria-label={msg("dashboard.reviewsClient.mois_archives")} className="card p-2">
            <ul className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
              {list.map((r) => (
                <li key={r.id} className="shrink-0"><button onClick={() => setSel(r.id)} aria-current={sel === r.id ? "page" : undefined}
                  className={`w-full text-left text-sm px-3 py-2 rounded-md whitespace-nowrap ${sel === r.id ? "bg-cream text-ink font-medium" : "text-muted hover:text-ink"}`}>
                  {MONTHS[r.month - 1]} {r.year}</button></li>
              ))}
            </ul>
          </nav>
          {cur && (
            <article className="card p-6 space-y-6">
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold capitalize">{MONTHS[cur.month - 1]} {cur.year}</h2>
                <p className="text-xs text-muted">Générée le {formatDate(cur.content.generatedAt)}{cur.version > 1 ? ` · version ${cur.version}` : ""}</p>
              </header>
              {cur.content.sections.map((sec) => (
                <section key={sec.title}>
                  <h3 className="text-sm font-semibold mb-2">{sec.title}</h3>
                  <ul className="space-y-2">
                    {sec.lines.map((l, k) => (
                      <li key={k} className="text-sm">
                        <span className={`money ${l.tone === "negative" ? "text-negative" : l.tone === "positive" ? "text-positive" : "text-ink"}`}>{l.text}</span>
                        {showTrace && <span className="block text-xs text-muted mt-0.5">Calcul : {l.trace}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              <footer className="flex flex-wrap items-center gap-2 pt-4 border-t border-line">
                <Button variant="ghost" onClick={() => setShowTrace(!showTrace)} aria-pressed={showTrace}>{showTrace ? "Masquer les calculs" : "Afficher les calculs"}</Button>
                <Button variant="ghost" onClick={() => regenerate(cur)}>{msg("dashboard.reviewsClient.recalculer_avec_les_donnees")}</Button>
                {notice && <span className="text-xs text-muted" role="status">{notice}</span>}
              </footer>
              <Note>{msg("dashboard.reviewsClient.instantane_fige_au_moment")}</Note>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
