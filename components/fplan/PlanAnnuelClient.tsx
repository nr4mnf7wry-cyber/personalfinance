"use client";
// Plan › Plan annuel : une seule page.
//  • « Plan N+1–N+3 » : récapitulatif + un tableau (lignes de revenus et de charges, une ligne par nom) avec l'année en
//    cours (réel saisi + estimation des mois restants) et les 3 années du plan, modifiables. Une ligne peut être ajoutée
//    pour une charge ou un revenu futur. Plan précédent affiché en petit sous les années qu'il couvrait.
//  • Compte neuf, ou année sans saisies : la colonne de l'année en cours s'écrit à la main, ligne par ligne ; les noms
//    courants sont proposés. Pas encore de plan pour l'année en cours : il peut être préparé (réel = l'an dernier).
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
import { starterNames } from "@/lib/budget/starter";
import { useCouple } from "@/lib/couple/client";
import { shortRevenue, withName, type Owner } from "@/lib/couple/names";
import { sameNameKey } from "@/lib/fplan/adapters";
import { DEFAULT_PLAN_SETTINGS, PLAN_HORIZON } from "@/lib/fplan/settings";
import type { Group, LandingMethod, PhasingRule, PlanLine } from "@/lib/fplan/types";
import { usePlanCompute } from "@/lib/fplan/usePlanCompute";
import { activeVersion, usePlanData, type VersionFull } from "@/lib/hooks/usePlanData";
import type { PlanGoals } from "@/lib/hooks/usePlanGoals";
import { usePlanInput } from "@/lib/hooks/usePlanInput";
import { applyCellInput, cellRef, GROUP_LABEL, setNote, simpleCols, versionPayload, type Col } from "@/lib/plan/grid";
import { trackPlan } from "@/lib/plan/track";

type View = "suivi" | "plan";
const span = (y: number) => ({ id: String(y), label: `Plan ${y}–${y + PLAN_HORIZON - 1}` });

export default function PlanAnnuelClient() {
  const [now] = useState(() => new Date());
  const Y = now.getFullYear(); const early = now.getMonth() + 1 < DEFAULT_PLAN_SETTINGS.planningMonth;
  // Plan préparé : l'an prochain (Y+1 … Y+3) ; en début d'année sans plan enregistré, celui de l'année en cours d'abord
  const [picked, setPicked] = useState<number | null>(null); const [auto, setAuto] = useState(Y + 1); const P = picked ?? auto;
  const data = usePlanData(P);
  const pin = usePlanInput(data, { version: data.active });
  const draft = usePlanDraft(pin.input, `${P}:${data.active?.id ?? "-"}`);
  const { result, busy } = usePlanCompute(draft.input, draft.changed);
  const wide = useWide();
  const toast = useToast();
  const [drawer, setDrawer] = useState<DrawerTarget | null>(null);
  const [showEvents, setShowEvents] = useState(false);
  const [saving, setSaving] = useState(false); const [added, setAdded] = useState<string | null>(null);

  // Plan de l'année en cours (préparé l'an dernier) : suivi plan / réel, et montants « précédents » des années communes
  const currentSummary = useMemo(() => (data.versions ? activeVersion(data.versions, Y) : null), [data.versions, Y]);
  const [current, setCurrent] = useState<VersionFull | null>(null);
  const { loadVersion } = data;
  useEffect(() => {
    if (!currentSummary) { setCurrent(null); return; }
    let live = true; loadVersion(currentSummary.id).then((v) => { if (live) setCurrent(v); }).catch(() => { if (live) setCurrent(null); });
    return () => { live = false; };
  }, [currentSummary, loadVersion]);
  useEffect(() => { if (data.versions) setAuto(early && !currentSummary ? Y : Y + 1); }, [data.versions, currentSummary, early, Y]);
  const [tab, setTab] = useState<View | null>(null); const { locked, members, view } = useCouple(); // vue d'un prénom, aperçu : consultation
  useEffect(() => { if (/[?&](objectif|nouveau|type|hypotheses)=/.test(window.location.search)) setTab("plan"); }, []);
  const shown: View = P === Y ? "plan" : currentSummary ? tab ?? (now.getMonth() + 1 >= DEFAULT_PLAN_SETTINGS.planningMonth ? "plan" : "suivi") : "plan";

  const previous = useMemo(() => {
    if (!current || P === Y) return undefined;
    const m = new Map<string, number | null>();
    for (const l of current.lines) for (const c of l.cells) if (c.year > Y) {
      const k = `${pin.alias[l.key] ?? l.key}|${c.year}`; const prev = m.get(k);
      m.set(k, prev == null ? c.userValue : c.userValue == null ? prev : prev + c.userValue);
    }
    return m;
  }, [current, pin.alias, Y, P]);
  const track = useMemo(() => (current ? trackPlan(current, result, pin.alias) : null), [current, result, pin.alias]);

  // Modifications non enregistrées : avertissement en quittant la page
  useEffect(() => {
    if (!draft.dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [draft.dirty]);

  const { overrides, setOverrides, patchLine } = draft;
  const onInput = useCallback((key: string, year: number, text: string): string | null => {
    if (!result || locked || pin.readOnly.includes(key)) return "Lecture seule";
    const r = result.lines[key]; if (!r || r.isAggregate) return "Ligne de regroupement : modifiez ses sous-lignes";
    // Année de base (réel écrit à la main) : la référence est le montant calculé d'après les saisies
    const res = applyCellInput(overrides, { line: key, year, ref: cellRef(r, { key: year === result.baseYear ? "landing" : "plan", year }), nMinus1: r.actualN1.value }, text);
    if ("error" in res) return res.error;
    setOverrides(res.overrides, [key]); return null;
  }, [result, locked, pin.readOnly, overrides, setOverrides]);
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
    if (out.ok) { draft.markSaved(); if (P === Y) setPicked(Y); toast("Plan enregistré"); }
  };

  // Objectifs d'après le plan affiché, modifications en cours comprises
  const planGoals: PlanGoals = useMemo(() => ({ planYear: P, result, outcomes: new Map((result?.goals ?? []).map((g) => [g.id, g])), firstYear: result?.years[0] ?? null,
    active: data.activeSummary, versions: data.versions, loading: !result, busy, error: null }), [P, result, data.activeSummary, data.versions, busy]);
  const cols = useMemo(() => (result ? simpleCols(result) : []), [result]);
  const known = useMemo(() => new Set(Object.values(result?.lines ?? {}).filter((r) => !r.isNew && !r.isAggregate && (r.landing.manual ? r.landing.estimate : r.landing.landing) != null).map((r) => r.line.key)), [result]);
  const draftLines = draft.input?.lines; // à qui est chaque revenu, lignes ajoutées comprises
  const owners = useMemo(() => pin.owners && new Map<string, Owner>([...Array.from(pin.owners), ...(draftLines ?? []).filter((l) => l.key.startsWith("man:") && l.group === "revenus").map((l) => [l.key, l.person ?? null] as [string, Owner])]), [pin.owners, draftLines]);
  // Compte à deux : plan de l'année enregistré par une seule personne alors que l'autre a aussi des revenus
  const alone = useMemo(() => {
    if (!members || view || !current || !pin.owners) return null;
    const has = new Set(current.lines.filter((l) => l.group === "revenus").map((l) => pin.owners!.get(pin.alias[l.key] ?? l.key) ?? l.person)); const earns = new Set(Array.from(pin.owners.values()));
    const [on, off] = [members.filter((m) => has.has(m.id)), members.filter((m) => !has.has(m.id) && earns.has(m.id))];
    return on.length === 1 && off.length === 1 ? on[0].name : null;
  }, [members, view, current, pin.owners, pin.alias]);
  if (data.error && !data.ready) return <><PageHeader title="Plan annuel" /><ErrorState message="Plan indisponible." onRetry={data.reload} /></>;
  const header = (
    <PageHeader title="Plan annuel"
      menu={[{ label: "Hypothèses de planification", href: "/parametres/planification" }, { label: showEvents ? "Masquer les événements de vie" : "Événements de vie", onClick: () => setShowEvents((s) => !s) },
        ...(currentSummary && P !== Y && !locked ? [{ label: `Modifier le plan ${Y}`, onClick: () => setPicked(Y) }] : []),
        ...(draft.dirty ? [{ label: "Annuler les modifications", onClick: draft.reset }] : [])]}>
      {(currentSummary || early || P === Y) && <Segmented label="Vue" value={shown === "suivi" ? "suivi" : String(P)} onChange={(v) => { if (v === "suivi") { setPicked(null); setTab("suivi"); } else { setPicked(Number(v)); setTab("plan"); } }}
        items={[...(currentSummary ? [{ id: "suivi", label: `Suivi ${Y}` }] : []), ...(!currentSummary || P === Y ? [span(Y)] : []), span(Y + 1)]} />}
      {shown === "plan" && !locked && <Button size="sm" variant="primary" disabled={!result || busy || saving} onClick={save}>{saving ? "Enregistrement…" : "Enregistrer le plan"}</Button>}
    </PageHeader>
  );
  if (shown === "suivi") return <div className="space-y-6">{header}{track ? <TrackView track={track} alone={alone} onComplete={locked ? undefined : () => { setPicked(Y); setTab("plan"); }} /> : <PageSkeleton rows={8} />}</div>;
  if (!pin.ready || !result || !draft.input) return <>{header}<PageSkeleton rows={8} /></>;

  const errors = result.checks.filter((c) => c.level === "error");
  const events = data.events ?? [];
  const status: StatementStatus[] = [
    ...(draft.dirty ? [{ text: "Modifications non enregistrées", tone: "muted" as const, onClick: save }] : !data.active ? [{ text: "À enregistrer", tone: "muted" as const, onClick: save }] : []),
    ...errors.slice(0, 2).map((c) => ({ text: c.message, tone: "negative" as const })),
    ...(events.length && !showEvents ? [{ text: `Événements de vie · ${events.length}`, tone: "muted" as const, onClick: () => setShowEvents(true) }] : []),
    ...(result.order.length ? pin.flags.slice(0, 3) : []).map((f) => ({ text: f.label, tone: "warning" as const })),
  ];
  return (
    <div className="rise space-y-8">
      {header}
      <PlanSummary result={result} events={events} status={status} busy={busy} />
      <Suspense fallback={null}><GoalsPanel d={pin.goals} plan={planGoals} /></Suspense>
      {showEvents && <EventsTimeline events={events} years={result.years} lines={draft.input.lines} readOnly={locked}
        onAdd={data.addEvent} onUpdate={data.updateEvent} onRemove={data.removeEvent} />}
      {wide === false
        ? <PlanMobileList result={result} overrides={overrides} onOpen={onOpen} owners={owners} />
        : wide && <PlanGrid result={result} overrides={overrides} readOnly={locked} readOnlyLines={pin.readOnly} busy={busy} onOpen={onOpen} onInput={onInput}
            cols={cols} flat previous={previous} onRemove={draft.removeLine} owners={owners} focusLine={added} />}
      {!locked && <AddLine lines={draft.input.lines} known={known} owners={owners} onAdd={(l) => { draft.addLine(l); setAdded(l.key); }} />}
      <CellDrawer result={result} target={drawer} readOnly={locked || (!!drawer && pin.readOnly.includes(drawer.key))} onClose={() => setDrawer(null)}
        onInput={onInput} onNote={onNote} onMethod={onMethod} onPhasing={onPhasing} />
    </div>
  );
}

const ORDER: Exclude<Group, "projets">[] = ["revenus", "fixes", "variables"];
const ADD_GROUPS: { id: Exclude<Group, "projets">; label: string }[] = [{ id: "fixes", label: "Charge fixe" }, { id: "variables", label: "Charge variable" }, { id: "revenus", label: "Revenu" }];

/** Nouvelle ligne pour une charge ou un revenu qui n'existe pas encore : 0 tant qu'aucun montant n'est saisi.
 *  Peu de lignes (compte neuf) : les noms courants sont proposés, un clic ajoute la ligne et ouvre sa première cellule. */
function AddLine({ lines, known, owners, onAdd }: { lines: PlanLine[]; /** lignes chiffrées par des saisies */ known: Set<string>; owners?: Map<string, Owner>; onAdd: (l: PlanLine) => void }) {
  const { members } = useCouple(); const own = useOwnerField(undefined); const [owner, setOwner] = useState<Owner | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(""); const [group, setGroup] = useState<Exclude<Group, "projets">>("fixes");
  const [err, setErr] = useState<string | null>(null);
  const labels = (g: Group, who?: Owner) => lines.filter((l) => l.group === g && !l.key.startsWith("var:pillar:") && (who === undefined || owners?.get(l.key) === who)).map((l) => l.label);
  // Un groupe déjà alimenté par des saisies n'a plus besoin de propositions
  const seen = (g: Group, who?: Owner) => lines.some((l) => l.group === g && known.has(l.key) && (who === undefined || owners?.get(l.key) === who));
  // À deux : les revenus de chaque prénom ; « Salaire » déjà pris par l'autre devient « Salaire Léa »
  const starters = ORDER.flatMap((g) => (g === "revenus" && members ? members : [null]).map((m) => ({ g, who: m, names: seen(g, m?.id) ? [] : starterNames(g, m ? labels(g, m.id).map((n) => shortRevenue(n, m.name)) : labels(g)) }))).filter((x) => x.names.length > 0);
  const put = (group: Exclude<Group, "projets">, label: string, person?: Owner) => onAdd({ key: `man:${group}:${Date.now().toString(36)}`, group, ...(group === "revenus" && person ? { person } : {}), label: label.slice(0, 120), method: "manual", phasing: { kind: "even" }, source: { kind: "manual" } });
  const add = () => {
    const label = name.trim(); if (!label) { setErr("Nom requis"); return; }
    const fam = (g: Group) => (g === "revenus" ? "rev" : g === "projets" ? "proj" : "charge");
    if (lines.some((l) => !l.key.startsWith("var:pillar:") && fam(l.group) === fam(group) && sameNameKey(l.label) === sameNameKey(label))) { setErr(`« ${label} » existe déjà`); return; }
    if (own.needed && group === "revenus" && owner === undefined) { setErr("À qui ?"); return; }
    put(group, label, owner); setName(""); setErr(null); setOpen(false);
  };
  if (!open) return (
    <div className="space-y-4">
      {starters.length > 0 && <div className="plan-starters">{starters.map(({ g, who, names }) => (
        <div key={`${g}${who?.id ?? ""}`} role="group" aria-label={`Ajouter : ${GROUP_LABEL[g]}${who ? `, ${who.name}` : ""}`}>
          <span>{GROUP_LABEL[g]}{who && `, ${who.name}`}</span>
          {names.map((n) => <button key={n} type="button" onClick={() => put(g, who && labels(g).some((x) => sameNameKey(x) === sameNameKey(n)) ? withName(n, who.name) : n, who?.id)}>+ {n}</button>)}
        </div>))}</div>}
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Ajouter une ligne</Button>
    </div>
  );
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
