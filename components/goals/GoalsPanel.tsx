"use client";
// Objectifs, dans Plan › Plan annuel (pas de page à part) : progression, montant, échéance et statut d'après le plan ;
// ajout en une ligne (nom, montant, date). Un clic ouvre le détail dans un tiroir ; les types particuliers (réserve,
// dette) passent par l'assistant. Adresses : ?objectif=<id>, ?nouveau=1, ?type=&nom=&categorie=, ?hypotheses=1.
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import OwnerPicker, { useOwnerField } from "@/components/couple/OwnerPicker";
import { OwnerMark } from "@/components/couple/Rings";
import { FeasBadge, fmtMonth, fmtYear } from "@/components/goals/GoalBits";
import GoalDetail from "@/components/goals/GoalDetail";
import GoalWizard from "@/components/goals/GoalWizard";
import MigrationDrawer from "@/components/goals/MigrationDrawer";
import AssumptionsPanel from "@/components/plan/AssumptionsPanel";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import Drawer from "@/components/ui/Drawer";
import { fieldBase } from "@/components/ui/Field";
import Segmented from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/Toast";
import { errorOf, sendJson } from "@/lib/api";
import { useCouple } from "@/lib/couple/client";
import type { Owner } from "@/lib/couple/names";
import { goalMissing } from "@/lib/goals/missing";
import { quickGoal, type QuickKind } from "@/lib/goals/quick";
import type { GoalsData } from "@/lib/hooks/useGoalsData";
import { useGoalViews, type PlanGoals } from "@/lib/hooks/usePlanGoals";

type Panel = { kind: "goal"; id: string } | { kind: "wizard" } | { kind: "assumptions" } | null;
const KEYS = ["objectif", "nouveau", "hypotheses", "type", "nom", "categorie"];

export default function GoalsPanel({ d, plan }: { d: GoalsData; plan: PlanGoals }) {
  const views = useGoalViews(d.plans, plan);
  const q = useSearchParams(); const query = q?.toString() ?? "";
  const root = useRef<HTMLElement>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [adding, setAdding] = useState(false); const { locked } = useCouple(); // vue d'un prénom : consultation
  // Ouverture par l'adresse (recherche, alertes, Vue d'ensemble, Ce mois)
  useEffect(() => {
    const p = new URLSearchParams(query);
    if (p.get("objectif")) setPanel({ kind: "goal", id: p.get("objectif")! });
    else if (p.get("type")) setPanel({ kind: "wizard" });
    else if (p.get("hypotheses") === "1") setPanel({ kind: "assumptions" });
    else if (p.get("nouveau") === "1") { setAdding(true); root.current?.scrollIntoView({ block: "center" }); }
  }, [query]);
  const close = useCallback(() => {
    setPanel(null);
    const u = new URL(window.location.href); if (!KEYS.some((k) => u.searchParams.has(k))) return;
    KEYS.forEach((k) => u.searchParams.delete(k)); window.history.replaceState(window.history.state, "", u.toString());
  }, []);
  const live = useMemo(() => d.plans.filter((p) => !p.goal.archived && p.goal.status !== "closed").sort((a, b) => a.goal.priority - b.goal.priority), [d.plans]);
  const closed = useMemo(() => d.plans.filter((p) => p.goal.archived || p.goal.status === "closed"), [d.plans]);
  const current = panel?.kind === "goal" ? d.plans.find((p) => p.goal.id === panel.id) : null;

  return (
    <section ref={root} aria-label="Objectifs" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h2 text-ink">Objectifs</h2>
        {!adding && !locked && <Button size="sm" onClick={() => setAdding(true)}>Ajouter un objectif</Button>}
      </div>
      {adding && <QuickAdd d={d} priority={Math.min(5, live.length + 1)} onClose={() => setAdding(false)} onMore={() => { setAdding(false); setPanel({ kind: "wizard" }); }} />}
      {live.length > 0 && (
        <ul className="goals">
          {live.map((p) => {
            const v = views.get(p.goal.id)!; const o = plan.outcomes.get(p.goal.id);
            const deadline = p.input.targetDate?.getFullYear() ?? null;
            const late = v.completionYear != null && deadline != null && v.completionYear > deadline;
            return (
              <li key={p.goal.id}>
                <button type="button" className="goal" onClick={() => setPanel({ kind: "goal", id: p.goal.id })}>
                  <span className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 min-w-0"><OwnerMark owner={p.goal.ownerId} size={14} /><span className="goal-name font-medium text-ink truncate">{p.goal.name}</span></span>
                    <FeasBadge f={v.status} />
                  </span>
                  <span className="goal-bar block" role="img" aria-label={v.pct == null ? "Progression inconnue" : `Progression : ${Math.round(v.pct * 100)} %`}>
                    {v.pct != null && <span style={{ width: `${Math.min(1, Math.max(0, v.pct)) * 100}%` }} />}
                  </span>
                  <span className="flex flex-wrap justify-between gap-x-4 text-small text-muted tabular-nums">
                    <span>{p.input.current == null ? "—" : <Amount value={p.input.current} digits={0} />} sur {p.input.target == null ? "—" : <Amount value={p.input.target} digits={0} />}</span>
                    <span>{p.goal.period ?? fmtMonth(p.input.targetDate)}</span>
                  </span>
                  <span className="block text-caption text-muted mt-0.5">
                    {v.status === "unknown" && o ? goalMissing(o) : v.status === "done" ? "Montant réuni" : v.completionYear != null
                      ? <span className={late ? "text-warning" : ""}>Tenable en {fmtYear(v.completionYear, v.beyondHorizon)}{v.perMonth != null && v.perMonth > 0 && <> · <Amount value={v.perMonth} digits={0} /> par mois</>}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {closed.length > 0 && (
        <details className="text-small"><summary className="cursor-pointer text-muted">Clôturés ({closed.length})</summary>
          <ul className="mt-2">{closed.map((p) => <li key={p.goal.id}><button type="button" className="py-1.5 hover:underline" onClick={() => setPanel({ kind: "goal", id: p.goal.id })}>{p.goal.name}</button></li>)}</ul>
        </details>
      )}

      <Drawer open={panel?.kind === "goal"} title={current?.goal.name ?? "Objectif"} onClose={close}>
        {panel?.kind === "goal" && <GoalDetail id={panel.id} d={d} plan={plan} view={views.get(panel.id) ?? null} onClose={close} onAssumptions={() => setPanel({ kind: "assumptions" })} />}
      </Drawer>
      <Drawer open={panel?.kind === "wizard"} title="Nouvel objectif" onClose={close}>
        {panel?.kind === "wizard" && <GoalWizard d={d} onCreated={(id) => setPanel({ kind: "goal", id })} onCancel={close} />}
      </Drawer>
      <Drawer open={panel?.kind === "assumptions"} title="Hypothèses" onClose={close}>
        {panel?.kind === "assumptions" && <AssumptionsPanel a={d.assumptions} compact />}
      </Drawer>
      {panel == null && !adding && <MigrationDrawer d={d} plan={plan} goals={live} />}
    </section>
  );
}

const field = `${fieldBase} w-full px-3 py-2 mt-1`;
/** Ajout direct : nom, montant, échéance. « À dépenser » = projet (compté dans les charges du plan), « À garder » = épargne. */
function QuickAdd({ d, priority, onClose, onMore }: { d: GoalsData; priority: number; onClose: () => void; onMore: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(""); const [amount, setAmount] = useState<number | null>(null); const [date, setDate] = useState("");
  const [kind, setKind] = useState<QuickKind>("spend"); const [busy, setBusy] = useState(false);
  const own = useOwnerField(null); const [owner, setOwner] = useState<Owner>(null);
  const body = quickGoal({ name, amount, date, kind, priority });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!body || busy) return;
    setBusy(true);
    const r = await sendJson("/api/goals", "POST", { ...body, ...own.body(owner) }).catch(() => null);
    if (!r?.ok) { setBusy(false); toast(await errorOf(r, "Objectif non enregistré"), "error"); return; }
    await d.reload(); toast("Objectif ajouté", "success"); onClose();
  };
  return (
    <form onSubmit={submit} className="fade-in border-t border-line pt-4 space-y-3" aria-label="Nouvel objectif">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <label className="block text-small text-muted">Nom<input autoFocus className={field} value={name} maxLength={80} placeholder="ex. Voyage au Japon" onChange={(e) => setName(e.target.value)} /></label>
        <CurrencyInput label="Montant" value={amount} onChange={setAmount} required />
        <label className="block text-small text-muted">Échéance<input type="month" className={field} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Usage" items={[{ id: "spend", label: "À dépenser" }, { id: "keep", label: "À garder" }]} value={kind} onChange={(v) => setKind(v as QuickKind)} />
        {own.needed && <div className="w-72"><OwnerPicker compact value={owner} onChange={setOwner} /></div>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={!body || busy}>{busy ? "Ajout…" : "Ajouter l'objectif"}</Button>
        <Button size="sm" variant="ghost" onClick={onClose}>Annuler</Button>
        <button type="button" className="text-small text-muted underline underline-offset-2 hover:text-ink sm:ml-auto" onClick={onMore}>Réserve, dette ou comptes liés</button>
      </div>
    </form>
  );
}
