"use client";
import { useEffect, useState } from "react";
import PageHeader from "@/components/ui/PageHeader";
import Button from "@/components/ui/Button";
import { PageSkeleton, EmptyState } from "@/components/ui/States";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePreferences } from "@/lib/usePreferences";
import { buildMonthlyReview, isMonthComplete, MonthlyReviewContent } from "@/lib/monthlyReview";
import { reviewInputFor } from "@/lib/useInsightsAndReview";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
type Row = { id: string; year: number; month: number; version: number; content: MonthlyReviewContent; updatedAt: string };

export default function ReviewsClient() {
  const s = useWealthSnapshot();
  const { prefs, ready } = usePreferences();
  const [list, setList] = useState<Row[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [showTrace, setShowTrace] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = () => fetch("/api/reviews").then((r) => (r.ok ? r.json() : [])).then((l: Row[]) => {
    setList(l);
    const q = new URLSearchParams(window.location.search).get("mois");
    setSel((cur) => cur ?? (q ? l.find((x) => `${x.year}-${String(x.month).padStart(2, "0")}` === q)?.id ?? null : null) ?? l[0]?.id ?? null);
  });
  useEffect(() => { load(); }, []);

  async function regenerate(r: Row) {
    const t = s.monthTotals.find((m: any) => m.year === r.year && m.month === r.month);
    if (!isMonthComplete(t, r.year, r.month, new Date())) { setMsg("Mois incomplet : impossible de régénérer."); return; }
    const goals = await fetch("/api/goals").then((x) => (x.ok ? x.json() : [])).catch(() => []);
    const content = buildMonthlyReview(reviewInputFor(s, prefs, goals, r.year, r.month, new Date()));
    const res = await fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ year: r.year, month: r.month, content, replace: true }) });
    setMsg(res.ok ? "Revue recalculée avec les données actuelles (nouvelle version)." : "Échec du recalcul.");
    load();
  }

  if (!list || s.loading || !ready) return <PageSkeleton />;
  const cur = list.find((x) => x.id === sel);
  return (
    <div>
      <PageHeader title="Revues mensuelles" subtitle="Archivées automatiquement dès qu'un mois est complet (montants et soldes saisis)" />
      {list.length === 0 ? <EmptyState title="Aucune revue pour l'instant" hint="La revue d'un mois est générée dès que ses montants et ses soldes de compte sont saisis, une fois le mois terminé." /> : (
        <div className="grid lg:grid-cols-[220px_minmax(0,1fr)] gap-6 items-start">
          <nav aria-label="Mois archivés" className="card p-2">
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
                <p className="text-xs text-muted">Générée le {new Date(cur.content.generatedAt).toLocaleDateString("fr-FR")}{cur.version > 1 ? ` · version ${cur.version}` : ""}</p>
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
                <Button variant="ghost" onClick={() => regenerate(cur)}>Recalculer avec les données actuelles</Button>
                {msg && <span className="text-xs text-muted" role="status">{msg}</span>}
              </footer>
              <p className="text-xs text-muted">Instantané figé au moment de la génération : une correction ultérieure de vos données n'est reprise qu'après recalcul.</p>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
