"use client";
// Plan › Ce mois : le même planificateur que la Saisie (ouvert sur l'aperçu) — où j'en suis, ce qui arrive —
// plus le début de mois (Kakeibo), les piliers, l'épargne du mois et, en fin de mois, la répartition du reste.
// Plan actif de l'année : épargne visée = capacité du mois selon le plan, et « Plan vs réel » par groupe (répartition enregistrée).
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AccountsClient from "@/components/budget/AccountsClient";
import PlanVsActual from "@/components/plan/PlanVsActual";
import Planner from "@/components/planner/Planner";
import Amount from "@/components/ui/Amount";
import Button, { buttonClass } from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import InfoTip from "@/components/ui/InfoTip";
import PageHeader from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { errorOf, getJson, sendJson } from "@/lib/api";
import { displayCategory } from "@/lib/budget/categoryNames";
import { pillarBreakdown, type CalendarMonth, type MonthLine, type Pillar } from "@/lib/calendar/month";
import { softLimitStatus, suggestedProjects } from "@/lib/flux/flow";
import { num } from "@/lib/format";
import { usePeriod } from "@/lib/hooks/usePeriod";
import type { VersionSummary } from "@/lib/hooks/usePlanData";
import { usePlanner } from "@/lib/hooks/usePlanner";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { entriesActualGroups, planMonth, planVsActual } from "@/lib/plan/planVersions";
import { preparePlanYear } from "@/lib/plan/planYear";
import { savingsStatus } from "@/lib/plan/savingsStatus";
import { PILLAR_COLOR } from "@/lib/planner/colors";
import { legacySavings, monthSavings } from "@/lib/savings/savings";

export default function FluxClient() {
  const { year, month, setPeriod } = usePeriod();
  const toast = useToast();
  const c = usePlanner(year, month, toast);
  const ctx = c.ctx;
  const s = useWealthSnapshot();
  const { prefs, update } = usePreferences();
  const now = new Date();
  const complete = year * 12 + month < now.getFullYear() * 12 + now.getMonth() + 1;
  const cats = ctx.cats;
  const pillarOf = (name: string) => (cats.find((x) => x.name === name && x.group === "variables")?.pillar as Pillar) ?? null;
  const linesOf = (y: number, m: number): MonthLine[] => (s.entriesAll as any[]).filter((e) => e.year === y && e.month === m);
  const pillars = useMemo(() => {
    if (!c.data) return [];
    const prev = [1, 2, 3].map((k) => { const i = year * 12 + month - 1 - k; return linesOf(Math.floor(i / 12), (i % 12) + 1); });
    return pillarBreakdown(c.data.lines, pillarOf, prev);
  }, [c.data, s.entriesAll, cats, year, month]); // eslint-disable-line react-hooks/exhaustive-deps
  const limits = useMemo(() => softLimitStatus(s.entriesAll as any[], s.categories as any[], year, month), [s.entriesAll, s.categories, year, month]);
  const suggestions = useMemo(() => suggestedProjects(cats, ctx.goals as any, prefs.dismissedProjectSuggestions ?? []), [cats, ctx.goals, prefs.dismissedProjectSuggestions]);
  const savings = useMemo(() => {
    if (s.loading) return null;
    const t = (s.monthTotals as any[]).find((x) => x.year === year && x.month === month);
    const end = (s.balancesCapped as any[]).find((b) => b.year === year && b.month === month)?.endBalance ?? null;
    const prev = (s.balancesCapped as any[]).find((b) => b.year * 12 + b.month === year * 12 + month - 1)?.endBalance ?? null;
    return monthSavings(t, legacySavings(s.entriesAll as any[], year, month), prev, end, { tx: s.transactions as any[], instruments: s.instruments as any[], histories: s.histories, rates: s.rates }, year, month);
  }, [s, year, month]);
  // Plan vs réel du mois : plan = répartition mensuelle de la version active ; réel = mêmes règles que le réel du plan
  const planRows = useMemo(() => {
    const v = c.plan.version; if (!v || !c.data || s.loading) return null;
    const pm = planMonth(v, year, month);
    const days = (c.data.days as any[]).map((d) => ({ year, month, group: d.group, category: d.category, amount: d.amount, fixedCostId: d.fixedCostId ?? null, projectId: d.projectId ?? null }));
    return { rows: planVsActual(pm, entriesActualGroups((s.entriesAll as any[]).filter((e) => e.year === year && e.month === month), days, year, [month])), incomplete: pm.missing.length > 0, label: v.label };
  }, [c.plan.version, c.data, s.loading, s.entriesAll, year, month]);
  const prepare = usePreparePrompt(c.plan.versions);
  const avgIncome = useMemo(() => {
    const xs = [1, 2, 3].map((k) => (s.monthTotals as any[]).find((t) => t.year * 12 + t.month === year * 12 + month - k)?.revenus).filter((v): v is number => v != null && v > 0);
    return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  }, [s.monthTotals, year, month]);

  return (
    <div className="space-y-8">
      <PageHeader title="Ce mois" menu={[{ label: "Saisir", href: "/input" }, { label: "Analyse des dépenses", href: "/plan/analyse" }, { label: "Charges fixes", href: "/parametres/charges-fixes" }, { label: "Catégories et piliers", href: "/parametres/categories" },
        { label: prefs.monthEndReflection ? "Désactiver le bilan de fin de mois" : "Activer le bilan de fin de mois", onClick: () => update({ monthEndReflection: !prefs.monthEndReflection }) }]} />
      {c.plan.error && <p className="text-caption text-warning -mt-6">Plan indisponible : objectifs du mois selon vos réglages, pas selon le plan.</p>}
      {prepare != null && <p className="text-caption text-muted -mt-6"><Link href="/plan/annuel" className="text-accent-strong hover:underline">Préparer le plan {prepare}</Link></p>}
      <Planner p={c} focus="overview" year={year} month={month} onMonth={setPeriod}
        intro={c.cal && !complete && !c.data?.flow?.startConfirmedAt ? <StartCard cal={c.cal} avgIncome={avgIncome} flow={c.data?.flow ?? null} onConfirm={(p) => c.setFlow(p)} /> : undefined} />

      <SavingsSection savings={savings} target={c.cal?.totals.savingsGoal ?? null} />
      {planRows && <PlanVsActual rows={planRows.rows} title="Plan vs réel" version={planRows.label} incomplete={planRows.incomplete} />}

      {pillars.length > 0 && (
        <section aria-label="Piliers du mois" className="space-y-3">
          <h2 className="text-h3">Piliers<InfoTip text="Kakeibo : chaque catégorie de dépenses variables appartient à un pilier (Essentiel, Plaisir, Culture, Imprévu), choisi dans Catégories. Écart comparé à la moyenne des 3 mois précédents." /></h2>
          <ul className="space-y-2">
            {(() => { const max = Math.max(...pillars.map((p) => Math.max(p.value, p.avg3 ?? 0)), 1); return pillars.map((p) => (
              <li key={p.pillar} className="grid grid-cols-[6rem_1fr_auto] items-center gap-3 text-sm">
                <span className="truncate">{p.label}</span>
                <span className="relative h-2.5 rounded bg-line/60" aria-hidden="true">
                  <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${(p.value / max) * 100}%`, background: PILLAR_COLOR[p.pillar as Pillar | "none"] }} />
                  {p.avg3 != null && <span className="absolute -inset-y-0.5 w-0.5 bg-ink/50" style={{ left: `${(p.avg3 / max) * 100}%` }} />}
                </span>
                <span className="tabular-nums text-right"><Amount value={p.value} digits={0} />{p.diff != null && <span className={`block text-caption ${p.diff > 0 ? "text-warning" : "text-muted"}`}>{p.diff > 0 ? "+" : "−"}<Amount value={Math.abs(p.diff)} digits={0} /> vs moy.</span>}</span>
              </li>)); })()}
          </ul>
          {pillars.some((p) => p.pillar === "none") && <p className="text-caption text-muted"><Link href="/parametres/categories" className="underline">Classer les catégories</Link> pour compléter la répartition.</p>}
        </section>
      )}

      {limits.length > 0 && (
        <section aria-label="Limites indicatives" className="space-y-2">
          <h2 className="text-h3">Limites indicatives</h2>
          <ul className="divide-y divide-line border-y border-line">{limits.map((l) => (
            <li key={l.name} className="py-3 text-sm"><div className="flex justify-between gap-3"><span>{displayCategory(l.name)}</span><span className="tabular-nums text-muted"><Amount value={l.spent} digits={0} /> / <Amount value={l.limit} digits={0} /></span></div>
              <div className="mt-1.5 h-1 rounded bg-line overflow-hidden" aria-hidden="true"><div className={l.level === "over" ? "h-full bg-negative" : l.level === "near" ? "h-full bg-warning" : "h-full bg-accent"} style={{ width: `${Math.min(100, l.pct * 100)}%` }} /></div></li>))}</ul>
        </section>
      )}

      {complete && c.cal && !c.data?.flow?.reflection && prefs.monthEndReflection && <Reflection savingsGoal={c.cal.totals.savingsGoal} saved={savings?.savings ?? null} onSave={(r) => c.setFlow({ reflection: r })} />}
      {complete && c.cal && c.cal.totals.reste != null && c.cal.totals.reste > 0 && !(c.data?.flow as any)?.distributedAt && <Distribute amount={c.cal.totals.reste} year={year} month={month} goals={ctx.activeGoals.map((g) => ({ id: g.goalId, name: g.name }))} onDone={() => c.reload()} />}

      {suggestions.length > 0 && (
        <section className="card p-5 space-y-3" aria-label="Projets suggérés">
          {suggestions.map((name) => (
            <div key={name} className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <p>« {displayCategory(name)} » ressemble à un projet.</p>
              <div className="flex gap-2">
                <Link href={`/plan/objectifs?type=project&nom=${encodeURIComponent(name)}&categorie=${encodeURIComponent(name)}`} className={buttonClass("primary")}>Créer le projet</Link>
                <Button onClick={() => update({ dismissedProjectSuggestions: [...(prefs.dismissedProjectSuggestions ?? []), name] })}>Non merci</Button>
              </div>
            </div>))}
        </section>
      )}
      {!s.loading && (
        <details className="text-sm" id="repartition"><summary className="cursor-pointer text-muted">Répartition par compte</summary>
          <div className="mt-3"><AccountsClient year={year} month={month} categories={s.categories} entries={s.entries} monthTotals={s.monthTotals} onRefresh={s.refresh} /></div>
        </details>
      )}
    </div>
  );
}

// Début de mois : revenus attendus − charges fixes − objectif d'épargne = disponible pour dépenser ; un geste pour confirmer
function StartCard({ cal, avgIncome, flow, onConfirm }: { cal: CalendarMonth; avgIncome: number | null; flow: any; onConfirm: (p: Record<string, unknown>) => Promise<string | null> }) {
  const toast = useToast();
  const [income, setIncome] = useState<number | null>(flow?.expectedIncome ?? (cal.totals.incomeReceived > 0 ? Math.max(cal.totals.incomeReceived, avgIncome ?? 0) : avgIncome));
  // Épargne visée : valeur déjà confirmée, sinon celle du plan actif, sinon vos objectifs (computeCalendarMonth) — pas une case à remplir
  const goal: number | null = cal.totals.savingsGoal;
  const avail = income != null ? income - cal.totals.fixed - (goal ?? 0) - cal.totals.plannedScheduled : null;
  return (
    // Invitation en ligne, dans le relevé : disparaît une fois le mois confirmé
    <div aria-label="Confirmer le mois" role="group" className="statement-intro">
      <p className="text-small text-ink">Confirmez ce mois pour fixer le reste à dépenser.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44"><CurrencyInput label="Revenus attendus" value={income} onChange={setIncome} hint={avgIncome != null ? "Moyenne des 3 derniers mois" : undefined} /></div>
        <div className="pb-1"><p className="text-caption text-muted">{cal.totals.savingsGoalSource === "plan" ? "Épargne visée · plan" : "Épargne visée"}</p><p className="tabular-nums font-medium">{goal == null ? <Link href="/plan/objectifs" className="text-accent-strong">À fixer</Link> : <Amount value={goal} digits={0} />}</p></div>
        <div className="pb-1"><p className="text-caption text-muted">Disponible</p><p className="tabular-nums font-medium">{avail == null ? "—" : <Amount value={avail} digits={0} />}</p></div>
        <Button variant="primary" className="mb-1" disabled={income == null} onClick={async () => { const e = await onConfirm({ expectedIncome: income, confirmStart: true }); if (e) toast(e, "error"); }}>Confirmer</Button>
      </div>
    </div>
  );
}

// Fin de mois (facultatif, désactivé par défaut) : 3 questions courtes, façon Kakeibo
function Reflection({ savingsGoal, saved, onSave }: { savingsGoal: number | null; saved: number | null; onSave: (r: { wanted: number | null; improve: string }) => Promise<string | null> }) {
  const [wanted, setWanted] = useState<number | null>(savingsGoal); const [improve, setImprove] = useState("");
  return (
    <section aria-label="Bilan du mois" className="space-y-3 border-t border-line pt-5">
      <div className="grid sm:grid-cols-2 gap-3">
        <CurrencyInput label="Combien vouliez-vous épargner ?" value={wanted} onChange={setWanted} />
        <div><p className="text-caption text-muted">Combien avez-vous épargné ?</p><p className="tabular-nums font-medium py-2">{saved == null ? "—" : <Amount value={saved} digits={0} />}</p></div>
      </div>
      <label className="block text-small"><span className="text-muted">Que voulez-vous améliorer ?</span>
        <input value={improve} maxLength={280} onChange={(e) => setImprove(e.target.value)} className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2" /></label>
      <Button variant="primary" onClick={() => onSave({ wanted, improve })}>Enregistrer</Button>
    </section>
  );
}

function Distribute({ amount, year, month, goals, onDone }: { amount: number; year: number; month: number; goals: { id: string; name: string }[]; onDone: () => void }) {
  const [amounts, setAmounts] = useState<Record<string, number | null>>({}); const [busy, setBusy] = useState(false); const toast = useToast();
  const used = Object.values(amounts).reduce<number>((a, v) => a + (v ?? 0), 0); const left = Math.round((amount - used) * 100) / 100;
  async function submit() {
    setBusy(true);
    const items = [...Object.entries(amounts).filter(([, v]) => (v ?? 0) > 0).map(([goalId, v]) => ({ goalId, amount: v! })), ...(left > 0 ? [{ goalId: null, amount: left }] : [])];
    const r = await sendJson("/api/flow", "POST", { year, month, items }).catch(() => null); setBusy(false);
    if (!r?.ok) { toast(await errorOf(r, "Répartition impossible"), "error"); return; }
    toast("Reste réparti", "success"); onDone();
  }
  return (
    <section className="space-y-4 border-t border-line pt-5" aria-label="Répartir le reste">
      <h2 className="text-h3">Il vous reste <Amount value={amount} digits={0} />. Répartir vers :</h2>
      <div className="grid sm:grid-cols-2 gap-3">{goals.map((g) => <CurrencyInput key={g.id} label={g.name} value={amounts[g.id] ?? null} onChange={(v) => setAmounts((a) => ({ ...a, [g.id]: v }))} />)}</div>
      <p className={`text-sm ${left < 0 ? "text-negative" : "text-muted"}`}>Laisser sur le compte : <Amount value={Math.max(0, left)} digits={0} /></p>
      <Button variant="primary" onClick={submit} disabled={busy || left < 0}>Valider</Button>
    </section>
  );
}

// Épargne du mois : mesurée (Δ liquidités + investi net), comparée à l'épargne visée. Une phrase, un statut.
function SavingsSection({ savings, target }: { savings: ReturnType<typeof monthSavings> | null; target: number | null }) {
  if (!savings && target == null) return null;
  const st = savingsStatus(savings?.savings ?? null, target, savings?.reasons.find((r) => r.startsWith("Solde")) ?? null);
  const other = (savings?.reasons ?? []).filter((r) => !r.startsWith("Solde"));
  return (
    <section aria-label="Épargne du mois" id="epargne" className="space-y-3 border-t border-line pt-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h3">Épargne du mois<InfoTip text="Soldes de fin de mois + argent investi net − soldes du mois précédent. Les variations de cours n'en font pas partie (effet marché)." /></h2>
        {st.kind === "reached" && <span className="text-caption rounded px-1.5 py-0.5 bg-positive-soft text-positive">Atteinte</span>}
        {st.kind === "short" && <span className="text-caption rounded px-1.5 py-0.5 bg-warning-soft text-warning">Pas atteinte</span>}
      </div>
      {st.kind === "pending" ? (
        <p className="text-small text-muted">Mesurée en fin de mois, avec vos soldes{st.target != null && <> · visée <Amount value={st.target} digits={0} /></>}. <Link href="/input" className="text-accent-strong">Saisir les soldes</Link></p>
      ) : (
        <p className="text-small text-muted"><span className="overview-figure text-ink mr-1.5"><Amount value={st.realised} digits={0} /></span>
          {st.kind === "reached" && <>sur <Amount value={st.target} digits={0} /> visés{st.over >= 1 && <> · <Amount value={st.over} digits={0} /> de plus</>}</>}
          {st.kind === "short" && <>sur <Amount value={st.target} digits={0} /> visés · il manque <Amount value={st.missing} digits={0} /></>}
          {st.kind === "no_target" && <>épargnés · <Link href="/plan/objectifs" className="text-accent-strong">fixer une épargne visée</Link></>}
        </p>
      )}
      {savings && savings.savings != null && (savings.rate != null || savings.market != null || savings.employerReceived > 0) && (
        <p className="text-caption text-muted">
          {savings.rate != null && <>Taux d&apos;épargne {num(savings.rate * 100, 1)} %</>}
          {savings.market != null && <> · effet marché <Amount value={savings.market} digits={0} /></>}
          {savings.employerReceived > 0 && <> · actions reçues <Amount value={savings.employerReceived} digits={0} /></>}
        </p>
      )}
      {other.length > 0 && <p className="text-caption text-warning">{other.join(" · ")}</p>}
    </section>
  );
}

// Invitation discrète « Préparer le plan N+1 » : du mois de préparation (Hypothèses de planification) à décembre
function usePreparePrompt(versions: VersionSummary[] | null) {
  const [today] = useState(() => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() + 1 }; });
  const [planningMonth, setPlanningMonth] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    getJson<{ settings: { planningMonth: number } }>(`/api/fplan/settings?planYear=${today.year + 1}`).then((r) => { if (live) setPlanningMonth(r.settings.planningMonth); }).catch(() => {});
    return () => { live = false; };
  }, [today.year]);
  return preparePlanYear(versions, today, planningMonth);
}
