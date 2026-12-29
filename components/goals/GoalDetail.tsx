"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { MoneyTooltip, MONEY_AXIS } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import { FeasBadge, FUNDING_LABEL, GoalOptions, Progress, STATUS_LABEL, TypeIcon, TYPE_LABEL, fmtMonth, fmtYear } from "@/components/goals/GoalBits";
import SourcesEditor from "@/components/goals/SourcesEditor";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { useConfirm } from "@/components/ui/Dialog";
import { fieldBase } from "@/components/ui/Field";
import InfoTip from "@/components/ui/InfoTip";
import RowMenu from "@/components/ui/RowMenu";
import { PageSkeleton, ErrorState, EmptyState } from "@/components/ui/States";
import StatusBadge from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { errorOf, sendJson } from "@/lib/api";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { axisEuro, num } from "@/lib/format";
import { projectSpending } from "@/lib/goals/current";
import { projectTracking } from "@/lib/goals/plan";
import type { GoalSource } from "@/lib/goals/sources";
import { goalMilestones, goalVerdict, type GoalView } from "@/lib/goals/verdict";
import type { GoalsData } from "@/lib/hooks/useGoalsData";
import type { PlanGoals } from "@/lib/hooks/usePlanGoals";
import { GOLD, SLATE, VIZ } from "@/lib/theme";

const field = `${fieldBase} w-full px-3 py-2 mt-1`;
const now = new Date();

// Détail d'un objectif — affiché dans un tiroir depuis Plan › Objectifs (jamais une page à part).
export default function GoalDetail({ id, d, plan: pg, view, onClose, onAssumptions }: { id: string; d: GoalsData; plan: PlanGoals; view: GoalView | null; onClose: () => void; onAssumptions: () => void }) {
  const toast = useToast(); const confirmDialog = useConfirm();
  const p = d.plans.find((x) => x.goal.id === id);
  const [editing, setEditing] = useState(false);
  const spending = useMemo(() => (p && p.goal.type === "project" ? projectSpending(d.snapshot.entriesAll as any[], p.goal) : []), [p, d.snapshot.entriesAll]);
  if (d.loading) return <PageSkeleton rows={5} />;
  if (d.error) return <ErrorState message={d.error} onRetry={d.reload} />;
  if (!p) return <EmptyState title="Objectif introuvable" action={<button type="button" className="underline" onClick={onClose}>Retour aux objectifs</button>} />;
  const g = p.goal; const v = view;

  async function patch(body: Record<string, unknown>, ok = "Enregistré") {
    const r = await sendJson(`/api/goals/${g.id}`, "PATCH", body).catch(() => null);
    if (!r?.ok) { toast(await errorOf(r, "Enregistrement impossible"), "error"); return false; }
    toast(ok, "success"); await d.reload(); return true;
  }
  async function remove() {
    if (!(await confirmDialog({ title: `Supprimer « ${g.name} » ?`, message: "Les dépenses saisies restent dans votre historique ; seul le lien au projet est retiré.", confirmLabel: "Supprimer", danger: true }))) return;
    const r = await sendJson(`/api/goals/${g.id}`, "DELETE").catch(() => null);
    if (r?.ok) { await d.reload(); onClose(); } else toast(await errorOf(r, "Suppression impossible"), "error");
  }
  const track = g.type === "project" ? projectTracking({ target: p.input.target, contributions: g.contributions, lines: g.lines, spending }) : null;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-small text-muted flex items-center gap-2"><TypeIcon type={g.type} />{TYPE_LABEL[g.type]} · {STATUS_LABEL[g.status] ?? g.status} · priorité {g.priority}</p>
        <RowMenu label="Actions sur l'objectif" actions={[
        { label: editing ? "Fermer la modification" : "Modifier", onClick: () => setEditing((e) => !e) },
        ...(g.type === "project" && g.status !== "closed" ? [{ label: "Clôturer le projet", onClick: async () => {
          if (await confirmDialog({ title: "Clôturer ce projet ?", message: "Le prévu et le réel sont figés, puis le projet est archivé. Les dépenses restent dans l'historique.", confirmLabel: "Clôturer" })) patch({ status: "closed" }, "Projet clôturé");
        } }] : []),
        { label: "Supprimer", onClick: remove },
      ]} />
      </div>

      {g.closingSummary && <ClosingSummary s={g.closingSummary} />}

      <section aria-label="Progression" className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="statement-label">Progression</p>
            <p className="statement-figure">{p.pct == null ? "—" : `${num(p.pct * 100, 1)} %`}</p>
          </div>
          {v && (pg.loading && !v.inPlan ? <span className="text-caption text-muted">Calcul du plan…</span> : <FeasBadge f={v.status} />)}
        </div>
        <Progress pct={p.pct} label="Progression" />
        <p className="text-small text-muted">{p.input.current == null ? "—" : <Amount value={p.input.current} digits={0} />} sur {p.input.target == null ? "—" : <Amount value={p.input.target} digits={0} />}</p>
        {v && <VerdictLine v={goalVerdict(v, p.input)} />}
      </section>

      <SourcesSection p={p} d={d} onEdit={() => setEditing(true)} />
      {v && <Funding v={v} planYear={pg.planYear} active={!!pg.active} onAssumptions={onAssumptions} />}
      {v && <Milestones v={v} p={p} />}
      {v && <Timeline p={p} v={v} />}
      {g.type === "wealth" && v && <Probability v={v} />}
      {editing && <EditForm p={p} d={d} onSave={async (b) => { if (await patch(b)) setEditing(false); }} sources={d.sources} cats={d.snapshot.categories as any[]} />}

      {track && (
        <section aria-label="Budget du projet" className="space-y-3">
          <h2 className="text-h3">Budget du projet</h2>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            {[["Mis de côté", track.setAside], ["Dépensé", track.spent], ["Disponible", track.available], ["Reste à épargner", track.remainingToSave]].map(([l, v]) => (
              <div key={l as string}><dt className="text-caption text-muted">{l}</dt><dd className="tabular-nums font-medium">{v == null ? "—" : <Amount value={v as number} digits={0} />}</dd></div>))}
          </dl>
          <Lines g={g} track={track} onSave={(lines) => patch({ lines })} />
          <details className="text-sm"><summary className="cursor-pointer text-muted">Dépenses liées ({spending.length})</summary>
            {spending.length === 0 ? <p className="mt-2 text-muted">Aucune. Dans « + Saisie », choisissez ce projet dans le champ « Projet » d'une ligne{g.linkedCategory ? `, ou saisissez dans la catégorie « ${g.linkedCategory} »` : ""}.</p> : (
              <ul className="mt-2 divide-y divide-line">{spending.map((s, i) => <li key={i} className="py-2 flex justify-between gap-3"><span>{MONTH_SHORT[s.month - 1]} {s.year} · {s.category}{s.auto && <span className="text-caption text-muted"> (catégorie liée)</span>}</span><Amount value={s.amount} /></li>)}</ul>)}
          </details>
        </section>
      )}
      <Contributions p={p} onChange={d.reload} />
    </div>
  );
}

function Milestones({ v, p }: { v: GoalView; p: any }) {
  const ms = goalMilestones(v, p.input, p.goal.contributions);
  return (
    <section aria-label="Jalons"><h2 className="text-h3 mb-2">Jalons</h2>
      <ol className="grid grid-cols-4 gap-2 text-center text-small">
        {ms.map((m) => (
          <li key={m.pct} className={`rounded-lg border p-2 ${m.reached ? "border-accent bg-cream/50 milestone-reached" : "border-line"}`}>
            <span className="block font-semibold">{m.pct * 100} %</span>
            <span className="text-caption text-muted">{m.reached ? `✓ ${fmtMonth(m.reached)}` : m.year != null ? `vers ${m.year}` : "—"}</span>
          </li>))}
      </ol>
    </section>
  );
}

// Financé par le plan : montant alloué à l'objectif chaque année (allocation du plan), lien vers le plan annuel
function Funding({ v, planYear, active, onAssumptions }: { v: GoalView; planYear: number; active: boolean; onAssumptions: () => void }) {
  const years = Object.keys(v.fundedByYear).map(Number).sort((a, b) => a - b);
  return (
    <section aria-label="Financé par le plan" className="space-y-2">
      <div className="flex items-center justify-between gap-2"><h2 className="text-h3">Financé par le plan</h2>
        <span className="text-caption text-muted"><Link href="/plan/annuel" className="underline">Plan {planYear}{active ? "" : " · référence"}</Link> · <button type="button" className="underline" onClick={onAssumptions}>Hypothèses</button></span></div>
      {years.length === 0 ? <p className="text-small text-muted">{v.inPlan ? "Aucun montant alloué par le plan." : "Objectif hors du plan (cible ou date à compléter)."}</p> : (
        <dl className="grid grid-cols-3 sm:grid-cols-5 gap-3 text-sm">
          {years.map((y) => <div key={y}><dt className="text-caption text-muted">{y}</dt><dd className="tabular-nums"><Amount value={v.fundedByYear[y]} digits={0} /></dd></div>)}
        </dl>
      )}
    </section>
  );
}

// Courbe : réel (cumul des versements) · prévu par le plan (valeur en fin d'année) · cible
function Timeline({ p, v }: { p: any; v: GoalView }) {
  const data = useMemo(() => {
    const g = p.goal; const t = p.input.target; const cur = p.input.current;
    const c = [...g.contributions].sort((a: any, b: any) => a.year * 12 + a.month - (b.year * 12 + b.month));
    const pts: { label: string; Réel?: number | null; Prévu?: number | null }[] = [];
    if (g.type === "project" && c.length) {
      let acc = 0; for (const x of c) { acc += x.amount; pts.push({ label: `${MONTH_SHORT[x.month - 1]} ${String(x.year).slice(2)}`, Réel: Math.round(acc) }); }
      const last = c[c.length - 1]; if (last.year * 12 + last.month < now.getFullYear() * 12 + now.getMonth() + 1 && cur != null) pts.push({ label: "Auj.", Réel: Math.round(cur) });
    }
    else if (cur != null) pts.push({ label: "Auj.", Réel: Math.round(cur) });
    if (cur == null) return { pts, t };
    if (pts.length) pts[pts.length - 1].Prévu = Math.round(cur);
    for (const [y, val] of Object.entries(v.valueByYear).sort(([a], [b]) => +a - +b)) if (val != null) pts.push({ label: `fin ${y}`, Prévu: Math.round(val) });
    return { pts, t };
  }, [p, v.valueByYear]);
  if (data.pts.length < 2) return null;
  return (
    <section aria-label="Évolution"><h2 className="text-h3 mb-2">Évolution</h2>
      <p className="sr-only">Montant actuel, valeur prévue par le plan en fin d&apos;année et cible.</p>
      <LazyChart height={220}>
        <LineChart data={data.pts} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: SLATE }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
          <YAxis className={MONEY_AXIS} tick={{ fontSize: 10, fill: SLATE }} tickFormatter={axisEuro} width={56} tickLine={false} axisLine={false} domain={[0, (max: number) => Math.max(max, data.t ?? 0) * 1.05]} />
          <Tooltip content={<MoneyTooltip />} />
          {data.t != null && <ReferenceLine y={data.t} stroke={GOLD} strokeDasharray="4 3" label={{ value: "Cible", fontSize: 10, fill: SLATE, position: "insideTopRight" }} />}
          <Line isAnimationActive={false} dataKey="Réel" stroke={VIZ[0]} strokeWidth={2} dot={false} connectNulls />
          <Line isAnimationActive={false} dataKey="Prévu" name="Prévu (plan)" stroke={VIZ[1]} strokeWidth={1.5} strokeDasharray="5 4" dot={false} connectNulls />
        </LineChart>
      </LazyChart>
    </section>
  );
}

// Probabilité Monte Carlo du plan (objectif d'investissement : versements du plan, Hypothèses partagées, allocation actuelle)
function Probability({ v }: { v: GoalView }) {
  return (
    <section aria-label="Probabilité d'atteinte" className="space-y-2">
      <h2 className="text-h3">Probabilité d&apos;atteinte <StatusBadge status="simulation" /></h2>
      {v.probability == null ? <p className="text-caption text-muted">{v.inPlan ? "Non calculée (allocation des placements, cible ou montant actuel inconnus)" : "Objectif hors du plan"}</p> :
        <p className="text-sm"><strong>{Math.round(v.probability * 100)} %</strong> des scénarios atteignent la cible à l&apos;échéance (versements du plan, hypothèses partagées).</p>}
    </section>
  );
}

// Sources du montant actuel : détail transparent de la répartition (jamais de montant saisi à la main)
function SourcesSection({ p, d, onEdit }: { p: any; d: GoalsData; onEdit: () => void }) {
  const al = p.allocation;
  return (
    <section aria-label="Sources" className="space-y-2">
      <div className="flex items-center justify-between gap-2"><h2 className="text-h3">D&apos;où vient le montant</h2><button type="button" className="text-small text-accent-strong" onClick={onEdit}>Modifier</button></div>
      {al && al.parts.length === 1 && al.contributionsAfter === 0 ? (
        <p className="text-sm flex justify-between gap-3"><span>{al.parts[0].label}{al.parts[0].asOf && <span className="text-caption text-muted"> · au {new Date(al.parts[0].asOf).toLocaleDateString("fr-BE")}</span>}
          {d.assumptions.allocationMode === "priority" && <InfoTip text="Source partagée : l'objectif le plus prioritaire se remplit d'abord jusqu'à sa cible, le suivant reçoit le reste." />}</span>
          <span className="tabular-nums">{al.parts[0].amount == null ? "—" : <Amount value={al.parts[0].amount} digits={0} />}</span></p>
      ) : !al ? (
        <p className="text-sm text-muted">{p.currentSource}. {p.goal.currentMode === "manual" ? "" : "Reliez un compte, un placement ou votre épargne totale pour un suivi automatique."}</p>
      ) : (
        <table className="w-full text-sm">
          <thead><tr className="text-caption text-muted"><th scope="col" className="text-left font-normal py-1">Source</th><th scope="col" className="text-right font-normal">Valeur</th><th scope="col" className="text-right font-normal">{d.assumptions.allocationMode === "fixed" ? "Part" : "Rang"}</th><th scope="col" className="text-right font-normal">Pour cet objectif</th></tr></thead>
          <tbody className="divide-y divide-line">
            {al.parts.map((x: any) => (
              <tr key={x.key}><td className="py-1.5">{x.label}{x.asOf && <span className="text-caption text-muted"> · au {new Date(x.asOf).toLocaleDateString("fr-BE")}</span>}</td>
                <td className="text-right tabular-nums">{x.sourceValue == null ? "—" : <Amount value={x.sourceValue} digits={0} />}</td>
                <td className="text-right tabular-nums text-muted">{x.pct != null ? `${x.pct} %` : x.rank != null ? `${x.rank}${x.rank === 1 ? "er" : "e"}` : "—"}</td>
                <td className="text-right tabular-nums">{x.amount == null ? "—" : <Amount value={x.amount} digits={0} />}</td></tr>))}
            {al.contributionsAfter > 0 && <tr><td className="py-1.5">Versements payés depuis (Plan › Ce mois)</td><td /><td /><td className="text-right tabular-nums"><Amount value={al.contributionsAfter} digits={0} /></td></tr>}
            <tr className="font-medium"><td className="py-1.5">Montant actuel</td><td /><td /><td className="text-right tabular-nums">{al.current == null ? "—" : <Amount value={al.current} digits={0} />}</td></tr>
          </tbody>
        </table>
      )}
      {d.assumptions.allocationMode === "priority" && al && (al.parts.length > 1 || al.contributionsAfter > 0) && <p className="text-caption text-muted">Source partagée : le plus prioritaire se remplit d&apos;abord.</p>}
    </section>
  );
}

function EditForm({ p, d, onSave, sources, cats }: { p: any; d: GoalsData; onSave: (b: Record<string, unknown>) => void; sources: any; cats: any[] }) {
  const g = p.goal;
  const [v, setV] = useState({ name: g.name, targetAmount: g.targetMode === "fixed" ? g.targetAmount : null, targetDate: g.targetDate ? String(g.targetDate).slice(0, 7) : "", period: g.period ?? "",
    priority: g.priority, fundingSource: g.fundingSource ?? "", status: g.status,
    reserveMonths: g.reserveMonths, linkedCategory: g.linkedCategory ?? "", debtId: g.debtId ?? "",
    contributionDay: g.contributionDay ?? null, sources: (g.sources ?? []) as GoalSource[] });
  const set = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  return (
    <form className="card p-5 grid sm:grid-cols-2 gap-4" onSubmit={(e) => { e.preventDefault(); onSave({ ...v, targetDate: v.targetDate ? `${v.targetDate}-01` : null, period: v.period || null, fundingSource: v.fundingSource || null,
      linkedCategory: v.linkedCategory || null, debtId: v.debtId || null, ...(g.targetMode === "fixed" ? { targetAmount: v.targetAmount } : { targetAmount: undefined }) }); }}>
      <label className="text-small"><span className="text-muted">Nom</span><input className={field} value={v.name} onChange={(e) => set({ name: e.target.value })} /></label>
      {g.targetMode === "fixed" ? <CurrencyInput label="Montant cible" value={v.targetAmount} onChange={(x) => set({ targetAmount: x })} required />
        : g.type === "reserve" ? <label className="text-small"><span className="text-muted">Mois de charges fixes</span><input type="number" min={1} max={24} step={0.5} className={field} value={v.reserveMonths ?? ""} onChange={(e) => set({ reserveMonths: e.target.value === "" ? null : Number(e.target.value) })} /></label>
        : <label className="text-small"><span className="text-muted">Dette</span><select className={field} value={v.debtId} onChange={(e) => set({ debtId: e.target.value })}><option value="">—</option>{sources.debts.map((x: any) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>}
      <label className="text-small"><span className="text-muted">Date cible</span><input type="month" className={field} value={v.targetDate} onChange={(e) => set({ targetDate: e.target.value })} /></label>
      <label className="text-small"><span className="text-muted">Période</span><input className={field} value={v.period} onChange={(e) => set({ period: e.target.value })} /></label>
      <label className="text-small"><span className="text-muted">Priorité</span><select className={field} value={v.priority} onChange={(e) => set({ priority: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></label>
      <label className="text-small"><span className="text-muted">Financé par</span><select className={field} value={v.fundingSource} onChange={(e) => set({ fundingSource: e.target.value })}><option value="">—</option>{Object.entries(FUNDING_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="text-small"><span className="text-muted">Jour du versement (Plan › Ce mois)</span><input type="number" min={1} max={31} className={field} value={v.contributionDay ?? ""} placeholder="à planifier" onChange={(e) => set({ contributionDay: e.target.value === "" ? null : Number(e.target.value) })} /></label>
      <div className="sm:col-span-2"><SourcesEditor value={v.sources} onChange={(x) => set({ sources: x })} d={d} /></div>
      {g.type === "project" && <>
        <label className="text-small"><span className="text-muted">Statut</span><select className={field} value={v.status} onChange={(e) => set({ status: e.target.value })}>{["preparation", "funding", "spending"].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></label>
        <label className="text-small"><span className="text-muted">Catégorie liée</span><select className={field} value={v.linkedCategory} onChange={(e) => set({ linkedCategory: e.target.value })}><option value="">—</option>{cats.filter((c) => c.group !== "revenus").map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}</select></label>
      </>}
      <div className="sm:col-span-2"><Button type="submit" variant="primary">Enregistrer</Button></div>
    </form>
  );
}

function Lines({ g, track, onSave }: { g: any; track: NonNullable<ReturnType<typeof projectTracking>>; onSave: (l: { id?: string; name: string; budget: number | null }[]) => void }) {
  const [rows, setRows] = useState<{ id?: string; name: string; budget: number | null }[]>(g.lines.map((l: any) => ({ id: l.id, name: l.name, budget: l.budget })));
  const [edit, setEdit] = useState(false);
  if (!edit) return (
    <div className="space-y-2">
      {track.lines.length > 0 ? (
        <table className="w-full text-sm"><caption className="sr-only">Sous-budgets</caption>
          <thead><tr className="text-caption text-muted text-left"><th scope="col" className="py-1 font-medium">Poste</th><th scope="col" className="text-right font-medium">Budget</th><th scope="col" className="text-right font-medium">Dépensé</th><th scope="col" className="text-right font-medium">Reste</th></tr></thead>
          <tbody className="divide-y divide-line">{track.lines.map((l) => (
            <tr key={l.id}><td className="py-2">{l.name}</td><td className="text-right tabular-nums">{l.budget == null ? "—" : <Amount value={l.budget} digits={0} />}</td><td className="text-right tabular-nums"><Amount value={l.spent} digits={0} /></td>
              <td className={`text-right tabular-nums ${l.left != null && l.left < 0 ? "text-negative" : ""}`}>{l.left == null ? "—" : <Amount value={l.left} digits={0} />}</td></tr>))}
            {track.unassigned > 0 && <tr><td className="py-2 text-muted">Non affecté</td><td /><td className="text-right tabular-nums"><Amount value={track.unassigned} digits={0} /></td><td /></tr>}
          </tbody></table>) : <p className="text-sm text-muted">Pas de sous-budget.</p>}
      {track.overBudget && <p className="text-sm text-negative">Le total dépensé dépasse la somme des sous-budgets.</p>}
      <Button onClick={() => setEdit(true)}>Modifier les postes</Button>
    </div>
  );
  return (
    <div className="space-y-2">
      {rows.map((l, i) => (
        <div key={i} className="flex gap-2 items-end">
          <label className="flex-1 text-small"><span className="sr-only">Poste</span><input className={field} value={l.name} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} /></label>
          <div className="w-36"><CurrencyInput label="Budget" value={l.budget} onChange={(v) => setRows(rows.map((x, k) => (k === i ? { ...x, budget: v } : x)))} /></div>
          <Button variant="ghost" aria-label={`Retirer ${l.name}`} onClick={() => setRows(rows.filter((_, k) => k !== i))}>×</Button>
        </div>))}
      <div className="flex gap-2"><Button onClick={() => setRows([...rows, { name: "", budget: null }])}>+ Poste</Button>
        <Button variant="primary" onClick={() => { onSave(rows.filter((r) => r.name.trim())); setEdit(false); }}>Enregistrer</Button><Button variant="ghost" onClick={() => setEdit(false)}>Annuler</Button></div>
    </div>
  );
}

function Contributions({ p, onChange }: { p: any; onChange: () => void }) {
  const toast = useToast(); const [amount, setAmount] = useState<number | null>(null);
  if (p.goal.type !== "project" && !p.allocation && p.goal.currentMode !== "manual") return (
    <section aria-label="Versements" className="text-sm text-muted"><h2 className="text-h3 text-ink mb-1">Versements</h2>Montant actuel lu automatiquement : {p.currentSource}.</section>);
  async function add() {
    const r = await sendJson(`/api/goals/${p.goal.id}/contributions`, "POST", { year: now.getFullYear(), month: now.getMonth() + 1, amount, source: "manual" }).catch(() => null);
    if (!r?.ok) { toast(await errorOf(r, "Ajout impossible"), "error"); return; } setAmount(null); onChange();
  }
  async function del(cid: string) {
    const r = await sendJson(`/api/goals/${p.goal.id}/contributions?cid=${cid}`, "DELETE").catch(() => null);
    if (!r?.ok) { toast(await errorOf(r, "Suppression impossible"), "error"); return; } onChange();
  }
  const list = [...p.goal.contributions].reverse();
  const SRC: Record<string, string> = { plan: "Versement prévu", distribution: "Répartition du reste libre", manual: "Ajout manuel" };
  return (
    <section aria-label="Versements" className="space-y-3"><h2 className="text-h3">Montants mis de côté</h2>
      {p.goal.type === "project" && <div className="flex items-start gap-2 max-w-sm"><div className="flex-1"><CurrencyInput label="Mettre de côté ce mois-ci" value={amount} onChange={setAmount} /></div><Button variant="primary" className="mt-6" disabled={!amount} onClick={add}>Ajouter</Button></div>}
      {list.length === 0 ? <p className="text-sm text-muted">Aucun montant pour l'instant.</p> : (
        <ul className="card divide-y divide-line text-sm">{list.map((c: any) => (
          <li key={c.id} className="px-4 py-2 flex items-center justify-between gap-3"><span>{MONTH_SHORT[c.month - 1]} {c.year} · <span className="text-muted">{SRC[c.source] ?? c.source}</span></span>
            <span className="flex items-center gap-2"><Amount value={c.amount} /><Button variant="ghost" aria-label="Retirer ce montant" onClick={() => del(c.id)}>×</Button></span></li>))}</ul>)}
    </section>
  );
}

function ClosingSummary({ s }: { s: any }) {
  return (
    <section className="card p-5 text-sm space-y-2" aria-label="Bilan de clôture"><h2 className="text-h3">Bilan : prévu et réel</h2>
      <p>Cible <Amount value={s.target} digits={0} /> · mis de côté <Amount value={s.setAside} digits={0} /> · dépensé <Amount value={s.spent} digits={0} />{s.budgetTotal != null && <> · budget des postes <Amount value={s.budgetTotal} digits={0} /></>}</p>
      {s.lines?.length > 0 && <ul className="text-muted">{s.lines.map((l: any) => <li key={l.name}>{l.name} : {l.budget == null ? "—" : <Amount value={l.budget} digits={0} />} prévu · <Amount value={l.spent} digits={0} /> réel</li>)}</ul>}
    </section>
  );
}

// Une phrase de verdict (année prévue par le plan), puis les options du plan, chacune sur sa ligne (montants masquables)
function VerdictLine({ v }: { v: ReturnType<typeof goalVerdict> }) {
  const eta = (y: number | null, m: number | null, beyond = false) => y != null ? <>Selon le plan{m != null && <> (<Amount value={m} digits={0} />/mois)</>}, cible atteinte en {fmtYear(y, beyond)}.</> : <>Cible non atteinte dans l&apos;horizon du plan.</>;
  if (v.kind === "done") return <p className="text-small text-positive">Objectif atteint.</p>;
  if (v.kind === "no_target") return <p className="text-small text-muted">Cible à définir.</p>;
  if (v.kind === "no_current") return <p className="text-small text-muted">Montant actuel inconnu : reliez une source.</p>;
  if (v.kind === "no_plan") return <p className="text-small text-muted">Hors du plan : indiquez une date cible.</p>;
  if (v.kind === "on_track") return <p className="text-small">{eta(v.year, v.perMonth, v.beyond)}</p>;
  if (v.kind === "incomplete") return <p className="text-small text-muted">Plan incomplet pour cet objectif.</p>;
  return (
    <div className="space-y-1.5">
      <p className="text-small">{v.deadlineYear != null && <>{v.passed ? "Échéance dépassée" : "En retard sur l'échéance"} ({v.deadlineYear}). </>}{eta(v.year, v.perMonth, v.beyond)}</p>
      <GoalOptions options={v.choices} />
    </div>
  );
}
