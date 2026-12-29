"use client";
// Plan › Plan annuel : préparation guidée (4 étapes) quand aucun plan n'est actif pour l'année, sinon synthèse + grille.
// Entrées : usePlanInput (données existantes) ; brouillon : usePlanDraft (modifications, choix par ligne) ;
// calcul : usePlanCompute (worker, incrémental) — la saisie ne bloque jamais, le dernier résultat reste affiché.
import { useCallback, useEffect, useMemo, useState } from "react";
import CellDrawer, { type DrawerTarget } from "@/components/fplan/CellDrawer";
import EventsTimeline from "@/components/fplan/EventsTimeline";
import { useWide } from "@/components/fplan/parts";
import PlanGrid from "@/components/fplan/PlanGrid";
import PlanMobileList from "@/components/fplan/PlanMobileList";
import PlanSummary from "@/components/fplan/PlanSummary";
import PlanWizard from "@/components/fplan/PlanWizard";
import ReforecastPanel from "@/components/fplan/ReforecastPanel";
import { usePlanDraft } from "@/components/fplan/usePlanDraft";
import { SaveDrawer, VersionPicker, WORKING, type SaveRequest } from "@/components/fplan/VersionBar";
import Button from "@/components/ui/Button";
import { inputClass } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import Segmented from "@/components/ui/Segmented";
import type { StatementStatus } from "@/components/ui/Statement";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { parseAmount } from "@/lib/fplan/parseCellInput";
import { DEFAULT_PLAN_SETTINGS } from "@/lib/fplan/settings";
import type { LandingMethod, PhasingRule } from "@/lib/fplan/types";
import { usePlanCompute } from "@/lib/fplan/usePlanCompute";
import { usePlanData, type VersionFull } from "@/lib/hooks/usePlanData";
import { usePlanInput } from "@/lib/hooks/usePlanInput";
import { applyCellInput, bulkApply, checksForSave, nextVersionLabel, setNote, versionPayload, type BulkAction, type Col } from "@/lib/plan/grid";

export default function PlanAnnuelClient() {
  const [now] = useState(() => new Date());
  const Y = now.getFullYear();
  const [planYear, setPlanYear] = useState(() => (now.getMonth() + 1 >= DEFAULT_PLAN_SETTINGS.planningMonth ? Y + 1 : Y));
  const data = usePlanData(planYear);
  const [viewId, setViewId] = useState(WORKING);
  useEffect(() => setViewId(WORKING), [planYear]);
  const versions = useMemo(() => (data.versions ?? []).filter((v) => v.baseYear === planYear), [data.versions, planYear]);
  const viewedSummary = viewId === WORKING ? null : versions.find((v) => v.id === viewId) ?? null;
  const [loaded, setLoaded] = useState<VersionFull | null>(null);
  const { loadVersion } = data;
  useEffect(() => {
    if (!viewedSummary) { setLoaded(null); return; }
    let live = true; loadVersion(viewedSummary.id).then((v) => { if (live) setLoaded(v); }).catch(() => { if (live) setLoaded(null); });
    return () => { live = false; };
  }, [viewedSummary, loadVersion]);
  const version = viewId === WORKING ? data.active : loaded?.id === viewId ? loaded : null;
  const readOnly = !!viewedSummary && viewedSummary.status !== "draft";
  const pin = usePlanInput(data, { version });
  const draft = usePlanDraft(viewId !== WORKING && !version ? null : pin.input, `${planYear}:${viewId}:${version?.id ?? "-"}`);
  const { result, busy } = usePlanCompute(draft.input, draft.changed);
  const wide = useWide();
  const toast = useToast();
  const [wizard, setWizard] = useState<boolean | null>(null);
  useEffect(() => setWizard(null), [planYear]);
  const wizardOpen = !readOnly && (wizard ?? (data.ready && !data.activeSummary));
  const [drawer, setDrawer] = useState<DrawerTarget | null>(null);
  const [saving, setSaving] = useState<{ activate: boolean } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  // Modifications non enregistrées : avertissement en quittant la page
  useEffect(() => {
    if (!draft.dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [draft.dirty]);

  const { overrides, setOverrides, patchLine } = draft;
  const onInput = useCallback((key: string, year: number, text: string): string | null => {
    if (readOnly || !result || pin.readOnly.includes(key)) return "Lecture seule";
    const r = result.lines[key]; if (!r || r.isAggregate) return "Ligne de regroupement : modifiez ses sous-lignes";
    const res = applyCellInput(overrides, { line: key, year, ref: r.years[year]?.ref ?? null, nMinus1: r.actualN1.value }, text);
    if ("error" in res) return res.error;
    setOverrides(res.overrides, [key]); return null;
  }, [readOnly, result, pin.readOnly, overrides, setOverrides]);
  const onNote = useCallback((key: string, year: number, note: string) => {
    const r = result?.lines[key]; if (!r || readOnly) return;
    setOverrides((o) => setNote(o, { line: key, year, ref: r.years[year]?.ref ?? null, nMinus1: r.actualN1.value }, note), [key]);
  }, [result, readOnly, setOverrides]);
  const onMethod = useCallback((key: string, m: LandingMethod) => patchLine(key, { method: m, methodOverridden: true }), [patchLine]);
  const onPhasing = useCallback((key: string, p: PhasingRule) => patchLine(key, { phasing: p }), [patchLine]);
  const onOpen = useCallback((key: string, col: Col) => setDrawer({ key, col }), []);
  const onSelect = useCallback((key: string, on: boolean) => setSelected((s) => { const n = new Set(s); if (on) n.add(key); else n.delete(key); return n; }), []);
  const bulk = (a: BulkAction) => {
    if (!result) return; const y = result.years[0]; const keys = Array.from(selected).filter((k) => result.lines[k] && !result.lines[k].isAggregate);
    const res = bulkApply(overrides, keys.map((k) => ({ line: k, year: y, ref: result.lines[k].years[y]?.ref ?? null, nMinus1: result.lines[k].actualN1.value })), a);
    setOverrides(res.overrides, keys);
    if (res.skipped.length) toast(`${res.skipped.length} ligne(s) sans base connue : inchangée(s)`, "info");
  };

  const save = async (r: SaveRequest): Promise<{ ok: boolean; blocked?: import("@/lib/hooks/usePlanData").CheckItem[] }> => {
    if (!result || !draft.input || busy) return { ok: false };
    const out = await data.saveVersion(versionPayload(result, draft.input, { label: r.label, type: "plan", activate: r.activate, acknowledge: r.acknowledge }));
    if (out.ok) {
      draft.markSaved(); toast(r.activate ? "Plan enregistré et activé" : "Brouillon enregistré");
      setViewId(r.activate ? WORKING : out.version.id); if (r.activate) setWizard(false);
      return { ok: true };
    }
    return { ok: false, blocked: out.blocked };
  };

  if (data.error && !data.ready) return <><Header /><ErrorState message="Plan indisponible." onRetry={data.reload} /></>;
  const N1 = planYear;
  const header = (
    <PageHeader title="Plan annuel" subtitle={result ? `Atterrissage ${result.baseYear} · plan ${result.years[0]}–${result.years[result.years.length - 1]}` : undefined}
      menu={[{ label: "Hypothèses de planification", href: "/parametres/planification" }, ...(draft.dirty ? [{ label: "Annuler les modifications", onClick: draft.reset }] : [])]}>
      <Segmented label="Année du plan" items={[Y, Y + 1].map((y) => ({ id: String(y), label: `Plan ${y}` }))} value={String(planYear)} onChange={(v) => setPlanYear(Number(v))} />
      {versions.length > 0 && <VersionPicker versions={versions} value={viewId} onChange={setViewId} />}
      {!wizardOpen && !readOnly && <Button size="sm" variant="secondary" onClick={() => setWizard(true)}>Préparer le plan {N1}</Button>}
      {planYear === Y && !wizardOpen && <ReforecastPanel year={Y} />}
      {!readOnly && !wizardOpen && <Button size="sm" variant="primary" disabled={!result || busy} onClick={() => setSaving({ activate: !data.activeSummary })}>Enregistrer une version</Button>}
    </PageHeader>
  );
  if (!pin.ready || !result || !draft.input) return <>{header}<PageSkeleton rows={8} /></>;

  const errors = result.checks.filter((c) => c.level === "error").length;
  const status: StatementStatus[] = [
    ...(draft.dirty ? [{ text: "Modifications non enregistrées", tone: "muted" as const, onClick: () => setSaving({ activate: !data.activeSummary }) }] : []),
    ...(readOnly ? [{ text: "Lecture seule · recalculé avec le réel à jour", tone: "muted" as const }] : []),
    ...(errors ? [{ text: `${errors} contrôle(s) en erreur`, tone: "negative" as const, onClick: () => setSaving({ activate: !data.activeSummary }) }] : []),
    ...pin.flags.slice(0, 3).map((f) => ({ text: f.label, tone: "warning" as const })),
  ];
  return (
    <div className="space-y-6">
      {header}
      {wizardOpen ? (
        <PlanWizard result={result} overrides={overrides} flags={pin.flags} readOnlyLines={pin.readOnly} onInput={onInput}
          onFinish={() => setSaving({ activate: true })} onClose={() => setWizard(false)} />
      ) : (
        <>
          <PlanSummary result={result} events={data.events ?? []} status={status} busy={busy} />
          <EventsTimeline events={data.events ?? []} years={result.years} lines={draft.input.lines} readOnly={readOnly}
            onAdd={data.addEvent} onUpdate={data.updateEvent} onRemove={data.removeEvent} />
          {selected.size > 0 && !readOnly && <BulkBar n={selected.size} onApply={bulk} onClear={() => setSelected(new Set())} year={result.years[0]} />}
          {wide === false
            ? <PlanMobileList result={result} overrides={overrides} onOpen={onOpen} />
            : wide && <PlanGrid result={result} overrides={overrides} readOnly={readOnly} readOnlyLines={pin.readOnly} busy={busy} onOpen={onOpen} onInput={onInput} selected={selected} onSelect={onSelect} />}
        </>
      )}
      <CellDrawer result={result} target={drawer} readOnly={readOnly || (!!drawer && pin.readOnly.includes(drawer.key))} onClose={() => setDrawer(null)}
        onInput={onInput} onNote={onNote} onMethod={onMethod} onPhasing={onPhasing} />
      {saving && <SaveDrawer key={String(saving.activate)} open defaultActivate={saving.activate} defaultLabel={nextVersionLabel(data.versions ?? [], planYear)}
        checks={checksForSave(result)} onClose={() => setSaving(null)} onSave={save} />}
    </div>
  );
}

function Header() { return <PageHeader title="Plan annuel" />; }

function BulkBar({ n, year, onApply, onClear }: { n: number; year: number; onApply: (a: BulkAction) => void; onClear: () => void }) {
  const [pct, setPct] = useState("");
  const p = parseAmount(pct.replace(/^\+/, "").replace(/%$/, "").trim()); const sign = pct.trim().startsWith("-") || pct.trim().startsWith("−") ? -1 : 1;
  const value = p == null ? null : sign * Math.abs(p);
  return (
    <div role="toolbar" aria-label="Lignes choisies" className="flex flex-wrap items-center gap-2 border-y border-line py-2 text-small">
      <span className="text-ink font-medium">{n} ligne{n > 1 ? "s" : ""} · {year}</span>
      <input aria-label="Variation en %" placeholder="+3 %" className={`${inputClass} w-24`} value={pct} onChange={(e) => setPct(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && value != null) onApply({ kind: "pct", pct: value }); }} />
      <Button size="sm" variant="secondary" disabled={value == null} onClick={() => value != null && onApply({ kind: "pct", pct: value })}>Appliquer</Button>
      <Button size="sm" variant="secondary" onClick={() => onApply({ kind: "ref" })}>= référence</Button>
      <Button size="sm" variant="secondary" onClick={() => onApply({ kind: "n1" })}>= N-1</Button>
      <Button size="sm" variant="ghost" onClick={onClear}>Effacer la sélection</Button>
    </div>
  );
}
