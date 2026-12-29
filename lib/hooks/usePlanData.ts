"use client";
// Données du plan pluriannuel pour Plan › Plan annuel (et Ce mois, Objectifs, Projection) : réglages, hypothèses par année,
// événements de vie, versions (liste + version active chargée en entier) et fonctions d'enregistrement.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { errorOf, getJson, sendJson } from "@/lib/api";
import { usePlanSettings } from "@/lib/hooks/usePlanSettings";

// TODO: remplacer par @/lib/fplan/types — copie locale du contrat SPEC (lib/fplan/types.ts absent de cette branche)
export type Group = "revenus" | "fixes" | "variables" | "projets";
export type LandingMethod = "schedule" | "seasonal" | "run_rate" | "last_year" | "manual";
export type PhasingRule = { kind: "even" } | { kind: "seasonal" } | { kind: "months"; months: number[] } | { kind: "schedule" };
export type LineKey = string;
export type PlanLine = {
  key: LineKey; group: Group; label: string; parent?: LineKey; pillar?: "essentiel" | "plaisir" | "culture" | "imprevu" | null;
  person?: string | null; method: LandingMethod; methodOverridden?: boolean; phasing: PhasingRule;
  source: { kind: "category" | "fixed_cost" | "salary" | "tax" | "investment_income" | "project" | "manual"; id?: string };
};
export type Driver = {
  type: "indexation" | "raise" | "bonus" | "inflation" | "inflation_pillar" | "inflation_category" | "contract_change" | "tax" | "investment_income";
  year: number; value: number | null; month?: number | null; target?: string | null; source?: { label: string; url?: string; date: string } | null;
};
export type LifeEvent = { id: string; date: string; label: string; effects: { line: LineKey | { newLine: PlanLine }; kind: "start" | "stop" | "change"; amountPerMonth?: number; pct?: number }[] };
// Fin de la copie locale

export type CheckItem = { level: "error" | "warning"; code: string; message: string; line?: LineKey | null; year?: number | null };
export type PlanCellDto = { year: number; refValue: number | null; userValue: number | null; overridden: boolean; note?: string | null; baseRefAtOverride?: number | null; months?: (number | null)[] | null };
export type SavedLine = PlanLine & { order?: number; cells: PlanCellDto[] };
export type VersionType = "plan" | "reforecast";
export type VersionStatus = "draft" | "active" | "archived";
export type VersionSummary = { id: string; label: string; type: VersionType; status: VersionStatus; baseYear: number; horizon: number; asOf: { year: number; month: number }; createdAt: string; checks: CheckItem[] };
export type VersionFull = VersionSummary & { settingsSnapshot: Record<string, unknown>; lines: SavedLine[] };
export type NewVersion = {
  label: string; type: VersionType; baseYear: number; horizon: number; asOf: { year: number; month: number };
  settingsSnapshot: Record<string, unknown>; checks: CheckItem[]; lines: SavedLine[]; acknowledge?: boolean; activate?: boolean;
};
/** Résultat d'un enregistrement de version : `blocked` = contrôles en erreur à confirmer (renvoyer avec acknowledge: true). */
export type SaveResult = { ok: true; version: VersionSummary } | { ok: false; blocked?: CheckItem[]; error: string };

/** Version active d'une année de base (par type) : la plus récente au statut « active ». */
export function activeVersion(list: VersionSummary[], baseYear: number, type: VersionType = "plan"): VersionSummary | null {
  return list.filter((v) => v.baseYear === baseYear && v.type === type && v.status === "active").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

export function usePlanData(planYear: number) {
  const toast = useToast();
  const s = usePlanSettings(planYear);
  const [events, setEvents] = useState<LifeEvent[] | null>(null);
  const [versions, setVersions] = useState<VersionSummary[] | null>(null);
  const [active, setActive] = useState<VersionFull | null>(null);
  const [error, setError] = useState<unknown>(null);

  const loadLists = useCallback(() => {
    setError(null);
    return Promise.all([getJson<LifeEvent[]>("/api/fplan/events"), getJson<{ versions: VersionSummary[] }>("/api/fplan/versions")])
      .then(([e, v]) => { setEvents(e); setVersions(v.versions); return v.versions; }).catch((e) => { setError(e); return null; });
  }, []);
  useEffect(() => { loadLists(); }, [loadLists]);

  const activeSummary = useMemo(() => (versions ? activeVersion(versions, planYear) : null), [versions, planYear]);
  const activeReforecast = useMemo(() => (versions ? activeVersion(versions, planYear, "reforecast") : null), [versions, planYear]);
  useEffect(() => {
    if (!activeSummary) { setActive(null); return; }
    let live = true;
    getJson<VersionFull>(`/api/fplan/versions/${encodeURIComponent(activeSummary.id)}`).then((v) => { if (live) setActive(v); }).catch((e) => { if (live) setError(e); });
    return () => { live = false; };
  }, [activeSummary]);

  const loadVersion = useCallback((id: string) => getJson<VersionFull>(`/api/fplan/versions/${encodeURIComponent(id)}`), []);

  const saveVersion = useCallback(async (v: NewVersion): Promise<SaveResult> => {
    const r = await sendJson("/api/fplan/versions", "POST", v).catch(() => null);
    if (r?.ok) { const version = (await r.json()) as VersionSummary; await loadLists(); return { ok: true, version }; }
    if (r?.status === 409) { const b = await r.json().catch(() => null); return { ok: false, blocked: b?.errors ?? [], error: b?.error ?? "Contrôles en erreur" }; }
    const error = await errorOf(r, "Version non enregistrée");
    toast(error, "error");
    return { ok: false, error };
  }, [loadLists, toast]);

  // Statut (activer, archiver) ou libellé : optimiste, rétabli en cas d'échec.
  const patchVersion = useCallback(async (id: string, patch: { status?: VersionStatus; label?: string }) => {
    const before = versions;
    const t = versions?.find((x) => x.id === id);
    const demoted = (v: VersionSummary) => patch.status === "active" && t && v.status === "active" && v.baseYear === t.baseYear && v.type === t.type;
    setVersions((l) => l && l.map((v) => (v.id === id ? { ...v, ...patch } : demoted(v) ? { ...v, status: "archived" } : v)));
    const r = await sendJson(`/api/fplan/versions/${encodeURIComponent(id)}`, "PATCH", patch).catch(() => null);
    if (r?.ok) { await loadLists(); return true; }
    setVersions(before);
    toast(await errorOf(r, "Version non modifiée"), "error");
    return false;
  }, [versions, loadLists, toast]);
  const archiveVersion = useCallback((id: string) => patchVersion(id, { status: "archived" }), [patchVersion]);

  // Événements de vie : optimistes, rétablis en cas d'échec.
  const addEvent = useCallback(async (e: Omit<LifeEvent, "id">) => {
    const r = await sendJson("/api/fplan/events", "POST", e).catch(() => null);
    if (r?.ok) { const created = (await r.json()) as LifeEvent; setEvents((l) => [...(l ?? []), created].sort((a, b) => a.date.localeCompare(b.date))); return created; }
    toast(await errorOf(r, "Événement non enregistré"), "error");
    return null;
  }, [toast]);
  const updateEvent = useCallback(async (id: string, patch: Partial<Omit<LifeEvent, "id">>) => {
    const before = events;
    setEvents((l) => l && l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    const r = await sendJson(`/api/fplan/events/${encodeURIComponent(id)}`, "PATCH", patch).catch(() => null);
    if (r?.ok) return true;
    setEvents(before); toast(await errorOf(r, "Événement non modifié"), "error");
    return false;
  }, [events, toast]);
  const removeEvent = useCallback(async (id: string) => {
    const before = events;
    setEvents((l) => l && l.filter((x) => x.id !== id));
    const r = await sendJson(`/api/fplan/events/${encodeURIComponent(id)}`, "DELETE").catch(() => null);
    if (r?.ok) return true;
    setEvents(before); toast(await errorOf(r, "Événement non supprimé"), "error");
    return false;
  }, [events, toast]);

  return {
    planYear,
    settings: s.settings, drivers: s.drivers, updateSettings: s.update, saveDrivers: s.saveDrivers,
    events, versions, active, activeSummary, activeReforecast,
    ready: s.ready && events != null && versions != null && (!activeSummary || active?.id === activeSummary.id),
    error: error ?? s.error,
    reload: () => { s.reload(); return loadLists(); },
    loadVersion, saveVersion, patchVersion, archiveVersion, addEvent, updateEvent, removeEvent,
  };
}
export type PlanData = ReturnType<typeof usePlanData>;
