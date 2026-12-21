"use client";
// Flux › Ce mois : Revenus nets − Charges fixes = Disponible − Variables − Épargne − Versements prévus = Reste libre.
// La saisie des montants réels reste dans « + Saisie » : cette page lit, confirme et répartit.
import Link from "next/link";
import { useMemo, useState } from "react";
import AccountsClient from "@/components/budget/AccountsClient";
import CategoryCleanup from "@/components/budget/CategoryCleanup";
import Amount from "@/components/ui/Amount";
import Button, { buttonClass } from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import InfoTip from "@/components/ui/InfoTip";
import { PrimaryKpi } from "@/components/ui/Kpi";
import MonthYearPicker from "@/components/ui/MonthYearPicker";
import PageHeader from "@/components/ui/PageHeader";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import StatusBadge from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { errorOf, sendJson } from "@/lib/api";
import { MONTH_LABELS } from "@/lib/budget/categories";
import { displayCategory } from "@/lib/budget/categoryNames";
import { softLimitStatus, suggestedProjects, type MonthFlow } from "@/lib/flux/flow";
import { useGoalsData } from "@/lib/hooks/useGoalsData";
import { usePeriod } from "@/lib/hooks/usePeriod";
import { usePreferences } from "@/lib/hooks/usePreferences";

const FIXED_LABEL = { saisie: "Saisi", confirme: "Confirmé", recurrents: "Prévu · à confirmer", inconnu: "Inconnu" } as const;

export default function FluxClient() {
  const { year, month, setPeriod } = usePeriod();
  const d = useGoalsData();
  const { prefs, update: updatePrefs } = usePreferences();
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const f = useMemo(() => d.flowOf(year, month), [d, year, month]);
  const cats = d.snapshot.categories as any[];
  const limits = useMemo(() => softLimitStatus(d.snapshot.entriesAll as any[], cats, year, month), [d.snapshot.entriesAll, cats, year, month]);
  const suggestions = useMemo(() => suggestedProjects(cats, d.goals, prefs.dismissedProjectSuggestions ?? []), [cats, d.goals, prefs]);
  const archived = cats.filter((c) => c.group === "fixes" && c.archivedBudget != null);
  const projectSpend = useMemo(() => {
    const es = (d.snapshot.entriesAll as any[]).filter((e) => e.year === year && e.month === month && e.projectId);
    return d.goals.filter((g) => es.some((e) => e.projectId === g.id)).map((g) => ({ goal: g, amount: es.filter((e) => e.projectId === g.id).reduce((a, e) => a + e.amount, 0) }));
  }, [d.snapshot.entriesAll, d.goals, year, month]);

  if (d.loading) return <PageSkeleton rows={5} />;
  if (d.error) return <ErrorState message={d.error} onRetry={() => { d.reload(); d.snapshot.refresh(); }} />;
  const label = `${MONTH_LABELS[month - 1]} ${year}`;
  return (
    <div className="space-y-8">
      <PageHeader title="Flux" subtitle={label} menu={[
        { label: "Nettoyer les noms de catégories", onClick: () => setCleanupOpen(true) },
        { label: "Saisir le mois", href: "/input" },
      ]}>
        <MonthYearPicker year={year} month={month} onChange={setPeriod} />
      </PageHeader>
      <CategoryCleanup categories={cats} prefs={prefs} update={updatePrefs} onDone={d.snapshot.refresh} forceOpen={cleanupOpen} onClose={() => setCleanupOpen(false)} />

      <section aria-label="Reste libre du mois">
        <PrimaryKpi label={f.complete ? "Reste libre" : "Reste libre à ce jour"} value={f.resteLibre}
          note={f.resteLibre == null ? (f.netIncome == null ? "Revenus du mois non saisis" : "Charges fixes inconnues") : f.complete ? "Mois terminé" : "Provisoire : le mois n'est pas terminé"} />
      </section>

      <Cascade f={f} year={year} month={month} onSaved={d.reload} />

      {f.complete && !f.distributed && f.resteLibre != null && f.resteLibre > 0 && <Distribute f={f} goals={d.active} onDone={() => { d.reload(); d.snapshot.refresh(); }} />}

      {suggestions.length > 0 && (
        <section className="card p-5 space-y-3" aria-label="Projets suggérés">
          {suggestions.map((name) => (
            <div key={name} className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <p>La catégorie <strong>{displayCategory(name)}</strong> ressemble à un projet. En faire un projet suivi (cible, date, sous-budgets) ?</p>
              <div className="flex gap-2">
                <Link href={`/objectifs/nouveau?type=project&nom=${encodeURIComponent(name)}&categorie=${encodeURIComponent(name)}`} className={buttonClass("primary")}>Créer le projet</Link>
                <Button onClick={() => updatePrefs({ dismissedProjectSuggestions: [...(prefs.dismissedProjectSuggestions ?? []), name] })}>Non merci</Button>
              </div>
            </div>
          ))}
        </section>
      )}

      {projectSpend.length > 0 && (
        <section aria-label="Dépenses des projets ce mois-ci">
          <h2 className="text-h3 mb-2">Projets ce mois-ci</h2>
          <ul className="card divide-y divide-line">
            {projectSpend.map(({ goal, amount }) => (
              <li key={goal.id} className="px-5 py-3 flex justify-between text-sm"><Link href={`/objectifs/${goal.id}`} className="hover:underline">{goal.name}</Link><Amount value={amount} /></li>
            ))}
          </ul>
        </section>
      )}

      {limits.length > 0 && (
        <section aria-label="Limites indicatives">
          <h2 className="text-h3 mb-2">Limites indicatives <InfoTip text="Repères facultatifs sur quelques dépenses variables. Activez-les ou retirez-les dans Paramètres › Catégories." /></h2>
          <ul className="card divide-y divide-line">
            {limits.map((l) => (
              <li key={l.name} className="px-5 py-3 text-sm">
                <div className="flex justify-between gap-3"><span>{displayCategory(l.name)}</span><span className="tabular-nums text-muted"><Amount value={l.spent} digits={0} /> / <Amount value={l.limit} digits={0} /></span></div>
                <div className="mt-1.5 h-1 rounded bg-line overflow-hidden" aria-hidden="true">
                  <div className={l.level === "over" ? "h-full bg-negative" : l.level === "near" ? "h-full bg-warning" : "h-full bg-accent"} style={{ width: `${Math.min(100, l.pct * 100)}%` }} />
                </div>
                {l.level !== "ok" && <p className="text-caption text-muted mt-1">{l.level === "over" ? "Au-delà du repère" : "Proche du repère"}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section id="repartition" className="space-y-3" aria-label="Répartition par compte">
        <AccountsClient year={year} month={month} categories={cats} entries={d.snapshot.entries} monthTotals={d.snapshot.monthTotals} onRefresh={d.snapshot.refresh} />
      </section>

      {archived.length > 0 && (
        <details className="text-sm text-muted">
          <summary className="cursor-pointer">Anciens budgets des charges fixes ({archived.length}) — archivés, rien n'est perdu</summary>
          <p className="mt-2">Les charges fixes viennent désormais des Récurrents et de la saisie. Vos anciens montants restent consultables :</p>
          <ul className="mt-2 space-y-1">{archived.map((c) => <li key={c.id} className="flex justify-between max-w-md"><span>{displayCategory(c.name)}</span><Amount value={c.archivedBudget} digits={0} /></li>)}</ul>
        </details>
      )}
    </div>
  );
}

function Cascade({ f, year, month, onSaved }: { f: MonthFlow; year: number; month: number; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<number | null>(f.fixed);
  const toast = useToast();
  async function save(v: number | null) {
    const r = await sendJson("/api/flow", "PUT", { year, month, fixedConfirmed: v }).catch(() => null);
    if (!r?.ok) { toast(await errorOf(r, "Enregistrement impossible"), "error"); return; }
    setEditing(false); onSaved();
  }
  const Row = ({ sign, label, value, badge, strong, children }: { sign?: string; label: string; value: number | null; badge?: React.ReactNode; strong?: boolean; children?: React.ReactNode }) => (
    <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 ${strong ? "bg-cream/40 font-semibold" : ""}`}>
      <span className="flex items-center gap-2 min-w-0"><span className="w-3 text-muted" aria-hidden="true">{sign}</span><span>{label}</span>{badge}</span>
      <span className="flex items-center gap-3">{children}<span className="tabular-nums">{value == null ? <span className="text-muted">—</span> : <Amount value={value} />}</span></span>
    </div>
  );
  return (
    <section aria-label="Flux du mois" className="card divide-y divide-line text-sm">
      <Row label="Revenus nets" value={f.netIncome} badge={f.netIncome == null ? <Link href="/input" className="text-caption underline">Saisir</Link> : <StatusBadge status="manual" />} />
      <Row sign="−" label="Charges fixes" value={f.fixed}
        badge={<span className={`text-caption rounded px-1.5 py-0.5 ${f.fixedSource === "recurrents" ? "bg-warning-soft text-warning" : "bg-gray-100 text-gray-600"}`}>{FIXED_LABEL[f.fixedSource]}</span>}>
        {f.fixedSource !== "saisie" && !editing && (
          <span className="flex gap-2">
            {f.fixedSource === "recurrents" && f.fixed != null && <Button size="sm" onClick={() => save(f.fixed)}>Confirmer</Button>}
            <Button size="sm" variant="ghost" onClick={() => { setValue(f.fixed); setEditing(true); }}>Corriger</Button>
          </span>
        )}
        {editing && (
          <span className="flex items-center gap-2">
            <CurrencyInput label="Charges fixes du mois" value={value} onChange={setValue} className="w-32" />
            <Button size="sm" variant="primary" onClick={() => save(value)} disabled={value == null}>OK</Button>
            {f.fixedSource === "confirme" && <Button size="sm" variant="ghost" onClick={() => save(null)}>Revenir aux Récurrents</Button>}
          </span>
        )}
      </Row>
      {f.fixedSource === "recurrents" && f.fixedItems.length > 0 && (
        <p className="px-5 py-2 text-caption text-muted">D'après les Récurrents : {f.fixedItems.slice(0, 6).map((i, k) => <span key={i.name}>{k > 0 && " · "}{displayCategory(i.name)} <Amount value={i.amount} digits={0} /></span>)}{f.fixedItems.length > 6 ? "…" : ""}</p>
      )}
      <Row sign="=" label="Disponible" value={f.disponible} strong />
      <Row sign="−" label={f.complete ? "Dépenses variables" : "Dépenses variables à ce jour"} value={f.variables} />
      {f.epargne > 0 && <Row sign="−" label="Épargne et investissements saisis" value={f.epargne} />}
      <Row sign="−" label="Versements prévus aux objectifs" value={f.allocations}
        badge={f.allocationLines.length ? <InfoTip text={f.allocationLines.map((a) => a.name).join(" · ")} /> : <Link href="/objectifs" className="text-caption underline">Aucun</Link>} />
      <Row sign="=" label="Reste libre" value={f.resteLibre} strong />
    </section>
  );
}

function Distribute({ f, goals, onDone }: { f: MonthFlow; goals: { id: string; name: string }[]; onDone: () => void }) {
  const total = f.resteLibre!;
  const [amounts, setAmounts] = useState<Record<string, number | null>>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const used = Object.values(amounts).reduce<number>((a, v) => a + (v ?? 0), 0);
  const left = Math.round((total - used) * 100) / 100;
  async function submit() {
    setBusy(true);
    const items = [...Object.entries(amounts).filter(([, v]) => (v ?? 0) > 0).map(([goalId, amount]) => ({ goalId, amount: amount! })), ...(left > 0 ? [{ goalId: null, amount: left }] : [])];
    const r = await sendJson("/api/flow", "POST", { year: f.year, month: f.month, items }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { toast(await errorOf(r, "Répartition impossible"), "error"); return; }
    toast("Reste libre réparti", "success"); onDone();
  }
  return (
    <section className="card p-5 space-y-4 border-accent" aria-label="Répartir le reste libre">
      <h2 className="text-h3">Il vous reste <Amount value={total} digits={0} />. Répartir vers :</h2>
      <div className="grid sm:grid-cols-2 gap-3">
        {goals.map((g) => (
          <CurrencyInput key={g.id} label={g.name} value={amounts[g.id] ?? null} onChange={(v) => setAmounts((a) => ({ ...a, [g.id]: v }))} />
        ))}
      </div>
      <p className={`text-sm ${left < 0 ? "text-negative" : "text-muted"}`}>Laisser sur le compte : <Amount value={Math.max(0, left)} digits={0} />{left < 0 && " — la répartition dépasse le reste libre"}</p>
      <div className="flex gap-2">
        <Button variant="primary" onClick={submit} disabled={busy || left < 0}>{busy ? "Enregistrement…" : "Valider la répartition"}</Button>
        {goals.length === 0 && <Link href="/objectifs/nouveau" className={buttonClass("secondary")}>Créer un objectif</Link>}
      </div>
    </section>
  );
}
