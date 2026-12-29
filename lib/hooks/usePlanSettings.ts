"use client";
// Hypothèses de planification d'une année de plan : réglages (PlanSettings) + hypothèses par année (PlanDriver).
// Mise à jour optimiste ; en cas d'échec, valeur précédente rétablie + message (comme usePreferences).
import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { getJson, sendJson } from "@/lib/api";
import type { SourcedValue } from "@/lib/fplan/defaults";
import type { PensionDefault, PlanSettingsData } from "@/lib/fplan/settingsSchema";
import type { Driver } from "@/lib/hooks/usePlanData";

export type SettingsResponse = {
  planYear: number; settings: PlanSettingsData; origin: "saved" | "inherited" | "default"; inheritedFrom: number | null;
  updatedAt: string | null; pension?: PensionDefault;
};
export type DriverRow = Driver & { id?: string; origin: "user" | "default"; hint?: string; checkedDate?: string };
export type DriversResponse = {
  planYear: number; saved: boolean; drivers: DriverRow[];
  references?: { healthIndex: SourcedValue[]; inflationActual: SourcedValue; pivotOvershoot: SourcedValue; wageIndexationHint: string };
};

type Patch = Partial<Omit<PlanSettingsData, "allocation" | "defaultMethod">> & { allocation?: Partial<PlanSettingsData["allocation"]>; defaultMethod?: Partial<PlanSettingsData["defaultMethod"]> };
/** Fusion d'un patch (allocation et méthodes fusionnées clé par clé). */
export function mergeSettings(s: PlanSettingsData, p: Patch): PlanSettingsData {
  return { ...s, ...p, allocation: { ...s.allocation, ...(p.allocation ?? {}) }, defaultMethod: { ...s.defaultMethod, ...(p.defaultMethod ?? {}) } } as PlanSettingsData;
}

export function usePlanSettings(planYear: number) {
  const toast = useToast();
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [drivers, setDrivers] = useState<DriversResponse | null>(null);
  const [error, setError] = useState<unknown>(null);
  const cur = useRef<{ s: SettingsResponse | null; d: DriversResponse | null }>({ s: null, d: null });
  cur.current = { s: settings, d: drivers };

  const load = useCallback(() => {
    setError(null);
    Promise.all([getJson<SettingsResponse>(`/api/fplan/settings?planYear=${planYear}`), getJson<DriversResponse>(`/api/fplan/drivers?planYear=${planYear}`)])
      .then(([s, d]) => { setSettings(s); setDrivers(d); }).catch(setError);
  }, [planYear]);
  useEffect(() => { setSettings(null); setDrivers(null); load(); }, [load]);

  // Réglages : la version COURANTE (pas celle du dernier rendu) reçoit le patch ; échec → valeur précédente.
  const update = useCallback(async (patch: Patch) => {
    const before = cur.current.s; if (!before) return false;
    const next = { ...before, settings: mergeSettings(before.settings, patch), origin: "saved" as const, inheritedFrom: null };
    setSettings(next); cur.current.s = next; // deux modifications rapides ne s'écrasent pas
    const r = await sendJson("/api/fplan/settings", "PUT", { planYear, settings: next.settings }).catch(() => null);
    if (r?.ok) return true;
    setSettings((s) => (s === next ? before : s));
    toast("Hypothèse non enregistrée : la valeur précédente est rétablie.", "error");
    return false;
  }, [planYear, toast]);

  // Hypothèses par année : remplacement en bloc de l'année de plan.
  const saveDrivers = useCallback(async (list: Driver[]) => {
    const before = cur.current.d; if (!before) return false;
    const next: DriversResponse = { ...before, saved: true, drivers: list.map((d) => ({ ...d, origin: "user" as const })) };
    setDrivers(next); cur.current.d = next;
    const r = await sendJson("/api/fplan/drivers", "PUT", { planYear, drivers: list.map(({ type, year, value, month, target, source }) => ({ type, year, value, month: month ?? null, target: target ?? null, source: source ?? null })) }).catch(() => null);
    if (r?.ok) { const body = await r.json().catch(() => null); if (body?.drivers) setDrivers((d) => (d === next ? { ...next, drivers: body.drivers } : d)); return true; }
    setDrivers((d) => (d === next ? before : d));
    toast("Hypothèse non enregistrée : la valeur précédente est rétablie.", "error");
    return false;
  }, [planYear, toast]);

  return { settings, drivers, error, ready: settings != null && drivers != null, reload: load, update, saveDrivers };
}

/** Clé d'une hypothèse : type + année + cible. */
export const driverKey = (d: Pick<Driver, "type" | "year" | "target">) => `${d.type}|${d.year}|${d.target ?? ""}`;
/**
 * Modifie (ou ajoute) une hypothèse. Une valeur changée par l'utilisateur perd la source externe (ce n'est plus la valeur
 * publiée) ; valeur et mois vides → null (« à compléter »), jamais 0. Une hypothèse optionnelle vidée est retirée.
 */
export function setDriver(list: Driver[], k: Pick<Driver, "type" | "year" | "target">, patch: { value?: number | null; month?: number | null }, removeIfEmpty = false): Driver[] {
  const key = driverKey(k);
  const i = list.findIndex((d) => driverKey(d) === key);
  const base: Driver = i >= 0 ? list[i] : { type: k.type, year: k.year, target: k.target ?? null, value: null, month: null, source: null };
  const valueChanged = patch.value !== undefined && patch.value !== base.value;
  const next: Driver = { ...base, ...patch, source: valueChanged ? null : base.source ?? null };
  const out = list.slice();
  if (removeIfEmpty && next.value == null && next.month == null) { if (i >= 0) out.splice(i, 1); return out; }
  if (i >= 0) out[i] = next; else out.push(next);
  return out;
}
