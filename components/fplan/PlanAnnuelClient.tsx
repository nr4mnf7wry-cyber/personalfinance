"use client";
// Plan › Plan annuel : une seule page.
//  • « Plan N+1–N+3 » : récapitulatif + un tableau (lignes de revenus et de charges, une ligne par nom) avec l'année en
//    cours (réel saisi + estimation des mois restants) et les 3 années du plan, modifiables. Une ligne peut être ajoutée
//    pour une charge ou un revenu futur. Plan précédent affiché en petit sous les années qu'il couvrait.
//  • Objectifs : ajoutés et suivis entre le récapitulatif et le tableau (GoalsPanel), détail dans un tiroir.
//  • « Suivi N » (si un plan de l'année en cours est enregistré) : plan face au réel saisi, mois par mois.
// Entrées : usePlanInput (données existantes) ; brouillon : usePlanDraft ; calcul : usePlanCompute (worker, incrémental).
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import OwnerPicker, { useOwnerField } from "@/components/couple/OwnerPicker";
import CellDrawer, { type DrawerTarget } from "@/components/fplan/CellDrawer";
import EventsTimeline from "@/components/fplan/EventsTimeline";
import { useWide } from "@/components/fplan/parts";
import PlanGrid from "@/components/fplan/PlanGrid";
import PlanMobileList from "@/components/fplan/PlanMobileList";
import PlanSummary from "@/components/fplan/PlanSummary";
import TrackView from "@/components/fplan/TrackView";
import { usePlanDraft } from "@/components/fplan/usePlanDraft";
import GoalsPanel from "@/components/goals/GoalsPanel";
import Button from "@/components/ui/Button";
import { inputClass } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import Segmented from "@/components/ui/Segmented";
import type { StatementStatus } from "@/components/ui/Statement";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useCouple } from "@/lib/couple/client";
import type { Owner } from "@/lib/couple/names";
import { sameNameKey } from "@/lib/fplan/adapters";
import { DEFAULT_PLAN_SETTINGS, PLAN_HORIZON } from "@/lib/fplan/settings";
import type { Group, LandingMethod, PhasingRule, PlanLine } from "@/lib/fplan/types";
import { usePlanCompute } from "@/lib/fplan/usePlanCompute";
import { activeVersion, usePlanData, type VersionFull } from "@/lib/hooks/usePlanData";
import type { PlanGoals } from "@/lib/hooks/usePlanGoals";
import { usePlanInput } from "@/lib/hooks/usePlanInput";
import { applyCellInput, setNote, simpleCols, versionPayload, type Col } from "@/lib/plan/grid";
import { trackPlan } from "@/lib/plan/track";

type View = "suivi" | "plan";

export default function PlanAnnuelClient() {
  const [now] = useState(() => new Date());
  const Y = now.getFullYear(); const P = Y + 1; // plan préparé cette année : P … P+2
  const data = usePlanData(P);
  const pin = usePlanInput(data, { version: data.active });
  const draft = usePlanDraft(pin.input, `${P}:${data.active?.id ?? "-"}`);
  const { result, busy } = usePlanCompute(draft.input, draft.changed);
  const wide = useWide();
  const toast = useToast();
  const [drawer, setDrawer] = useState<DrawerTarget | null>(null);
  const [showEvents, setShowEvents] = useState(false);
  const [saving, setSaving] = useState(false);

  // Plan de l'année en cours (préparé l'an dernier) : suivi plan / réel, et montants « précédents » des années communes
  const currentSummary = useMemo(() => (data.versions ? activeVersion(data.versions, Y) : null), [data.versions, Y]);
  const [current, setCurrent] = useState<VersionFull | null>(null);
  const { loadVersion } = data;
  useEffect(() => {
    if (!currentSummary) { setCurrent(null); return; }
    let live = true; loadVersion(currentSummary.id).then((v) => { if (live) setCurrent(v); }).catch(() => { if (live) setCurrent(null); });
    return () => { live = false; };
  }, [currentSummary, loadVersion]);
  const [tab, setTab] = useState<View | null>(null); const { view } = useCouple(); // vue d'un prénom : consultation
  useEffect(() => { if (/[?&](objectif|nouveau|type|hypotheses)=/.test(window.location.search)) setTab("plan"); }, []);
  const shown: View = currentSummary ? tab ?? (now.getMonth() + 1 >= DEFAULT_PLAN_SETTINGS.planningMonth ? "plan" : "suivi") : "plan";

  const previous = useMemo(() => {
    if (!current) return undefined;
    const m = new Map<string, number | null>();
    for (const l of current.lines) for (const c of l.cells) if (c.year > Y) {
      const k = `${pin.alias[l.key] ?? l.key}|${c.year}`; const prev = m.get(k);
      m.set(k, prev == null ? c.userValue : c.userValue == null ? prev : prev + c.userValue);
    }
    return m;
  }, [current, pin.alias, Y]);
  const track = useMemo(() => (current ? trackPlan(current, result, pin.alias) : null), [current, result, pin.alias]);

  // Modifications non enregistrées : avertissement en quittant la page
  useEffect(() => {
    if (!draft.dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [draft.dirty]);

  const { overrides, setOverrides, patchLine } = draft;
  const onInput = useCallback((key: string, year: number, text: string): string | null => {
    if (!result || view || pin.readOnly.includes(key)) return "Lecture seule";
    const r = result.lines[key]; if (!r || r.isAggregate) return "Ligne de regroupement : modifiez ses sous-lignes";
    const res = applyCellInput(overrides, { line: key, year, ref: r.years[year]?.ref ?? null, nMinus1: r.actualN1.value }, text);
    if ("error" in res) return res.error;
    setOverrides(res.overrides, [key]); return null;
  }, [result, view, pin.readOnly, overrides, setOverrides]);
  const onNote = useCallback((key: string, year: number, note: string) => {
    const r = result?.lines[key]; if (!r) return;
    setOverrides((o) => setNote(o, { line: key, year, ref: r.years[year]?.ref ?? null, nMinus1: r.actualN1.value }, note), [key]);
  }, [result, setOverrides]);
  const onMethod = useCallback((key: string, m: LandingMethod) => patchLine(key, { method: m, methodOverridden: true }), [patchLine]);
  const onPhasing = useCallback((key: string, p: PhasingRule) => patchLine(key, { phasing: p }), [patchLine]);
  const onOpen = useCallback((key: string, col: Col) => setDrawer({ key, col }), []);

  const save = async () => {
    if (!result || !draft.input || busy) return;
    setSaving(true);
    const out = await data.saveVersion(versionPayload(result, draft.input, { label: `Plan ${P}–${P + PLAN_HORIZON - 1}`, type: "plan", activate: true, acknowledge: true }));
    setSaving(false);
    if (out.ok) { draft.markSaved(); toast("Plan enregistré"); }
  };

  // Objectifs d'après le plan affiché, modifications en cours comprises
  const planGoals: PlanGoals = useMemo(() => ({ planYear: P, result, outcomes: new Map((result?.goals ?? []).map((g) => [g.id, g])), firstYear: result?.years[0] ?? null,
    active: data.activeSummary, versions: data.versions, loading: !result, busy, error: null }), [P, result, data.activeSummary, data.versions, busy]);
  const cols = useMemo(() => (result ? simpleCols(result) : []), [result]);
  if (data.error && !data.ready) return <><PageHeader title="Plan annuel" /><ErrorState message="Plan indisponible." onRetry={data.reload} /></>;
  const header = (
    <PageHeader title="Plan annuel"
      menu={[{ label: "Hypothèses de planification", href: "/parametres/planification" }, { label: showEvents ? "Masquer les événements de vie" : "Événements de vie", onClick: () => setShowEvents((s) => !s) },
        ...(draft.dirty ? [{ label: "Annuler les modifications", onClick: draft.reset }] : [])]}>
      {currentSummary && <Segmented label="Vue" items={[{ id: "suivi", label: `Suivi ${Y}` }, { id: "plan", label: `Plan ${P}–${P + PLAN_HORIZON - 1}` }]} value={shown} onChange={(v) => setTab(v as View)} />}
      {shown === "plan" && !view && <Button size="sm" variant="primary" disabled={!result || busy || saving} onClick={save}>{saving ? "Enregistrement…" : "Enregistrer le plan"}</Button>}
    </PageHeader>
  );
  if (shown === "suivi") return <div className="space-y-6">{header}{track ? <TrackView track={track} /> : <PageSkeleton rows={8} />}</div>;
  if (!pin.ready || !result || !draft.input) return <>{header}<PageSkeleton rows={8} /></>;

  const errors = result.checks.filter((c) => c.level === "error");
  const events = data.events ?? [];
  const status: StatementStatus[] = [
    ...(draft.dirty ? [{ text: "Modifications non enregistrées", tone: "muted" as const, onClick: save }] : !data.active ? [{ text: "À enregistrer", tone: "muted" as const, onClick: save }] : []),
    ...errors.slice(0, 2).map((c) => ({ text: c.message, tone: "negative" as const })),
    ...(events.length && !showEvents ? [{ text: `Événements de vie · ${events.length}`, tone: "muted" as const, onClick: () => setShowEvents(true) }] : []),
    ...pin.flags.slice(0, 3).map((f) => ({ text: f.label, tone: "warning" as const })),
  ];
  return (
    <div className="rise space-y-8">
      {header}
      <PlanSummary result={result} events={events} status={status} busy={busy} />
      <Suspense fallback={null}><GoalsPanel d={pin.goals} plan={planGoals} /></Suspense>
      {showEvents && <EventsTimeline events={events} years={result.years} lines={draft.input.lines} readOnly={!!view}
        onAdd={data.addEvent} onUpdate={data.updateEvent} onRemove={data.removeEvent} />}
      {wide === false
        ? <PlanMobileList result={result} overrides={overrides} onOpen={onOpen} owners={pin.owners} />
        : wide && <PlanGrid result={result} overrides={overrides} readOnly={!!view} readOnlyLines={pin.readOnly} busy={busy} onOpen={onOpen} onInput={onInput}
            cols={cols} flat previous={previous} onRemove={draft.removeLine} owners={pin.owners} />}
      {!view && <AddLine lines={draft.input.lines} onAdd={draft.addLine} />}
      <CellDrawer result={result} target={drawer} readOnly={!!view || (!!drawer && pin.readOnly.includes(drawer.key))} onClose={() => setDrawer(null)}
        onInput={onInput} onNote={onNote} onMethod={onMethod} onPhasing={onPhasing} />
    </div>
  );
}

const ADD_GROUPS: { id: Exclude<Group, "projets">; label: string }[] = [{ id: "fixes", label: "Charge fixe" }, { id: "variables", label: "Charge variable" }, { id: "revenus", label: "Revenu" }];

/** Nouvelle ligne pour une charge ou un revenu qui n'existe pas encore : 0 tant qu'aucun montant n'est saisi. */
function AddLine({ lines, onAdd }: { lines: PlanLine[]; onAdd: (l: PlanLine) => void }) {
  const own = useOwnerField(undefined); const [owner, setOwner] = useState<Owner | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(""); const [group, setGroup] = useState<Exclude<Group, "projets">>("fixes");
  const [err, setErr] = useState<string | null>(null);
  const add = () => {
    const label = name.trim(); if (!label) { setErr("Nom requis"); return; }
    const fam = (g: Group) => (g === "revenus" ? "rev" : g === "projets" ? "proj" : "charge");
    if (lines.some((l) => !l.key.startsWith("var:pillar:") && fam(l.group) === fam(group) && sameNameKey(l.label) === sameNameKey(label))) { setErr(`« ${label} » existe déjà`); return; }
    if (own.needed && group === "revenus" && owner === undefined) { setErr("À qui ?"); return; }
    onAdd({ key: `man:${group}:${Date.now().toString(36)}`, group, ...(group === "revenus" && owner ? { person: owner } : {}), label: label.slice(0, 120), method: "manual", phasing: { kind: "even" }, source: { kind: "manual" } });
    setName(""); setErr(null); setOpen(false);
  };
  if (!open) return <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Ajouter une ligne</Button>;
  return (
    <div className="flex flex-wrap items-center gap-2 text-small" role="group" aria-label="Nouvelle ligne">
      <input autoFocus aria-label="Nom de la ligne" placeholder="ex. Crèche, Loyer nouvel appartement" className={`${inputClass} w-64`} value={name}
        onChange={(e) => { setName(e.target.value); setErr(null); }} onKeyDown={(e) => { if (e.key === "Enter") add(); if (e.key === "Escape") setOpen(false); }} />
      <select aria-label="Type de ligne" className={`${inputClass} w-40`} value={group} onChange={(e) => setGroup(e.target.value as typeof group)}>
        {ADD_GROUPS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
      </select>
      {own.needed && group === "revenus" && <div className="w-72"><OwnerPicker compact value={owner} onChange={setOwner} /></div>}
      <Button size="sm" variant="primary" onClick={add}>Ajouter</Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
      {err && <p role="alert" className="w-full text-caption text-negative">{err}</p>}
    </div>
  );
}
