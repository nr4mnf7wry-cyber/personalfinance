"use client";
// Re-forecast et comparaison des versions d'un plan (année de base Y), pour Plan › Plan annuel.
//  • reforecast() : relance computePlan avec le réel de Y à ce jour (entrées du plan Y+1 : atterrissage de Y = réel YTD +
//    reste estimé, puis Y+1…), en reprenant les méthodes, répartitions et modifications du plan actif ; enregistre une
//    NOUVELLE version de type « reforecast », active pour ce type. Le plan d'origine n'est ni modifié ni archivé (l'API
//    n'archive que l'ancienne version active du même type). Disponible seulement pendant l'année Y (asOf dans Y).
//  • comparison : « Plan v1 · Re-forecast · Réel » par ligne et par année (lib/plan/planVersions.compareVersions).
import { useCallback, useEffect, useMemo, useState } from "react";
import { computePlan } from "@/lib/fplan/computePlan";
import { usePlanData, type SaveResult, type VersionFull } from "@/lib/hooks/usePlanData";
import { usePlanInput } from "@/lib/hooks/usePlanInput";
import { actualsByYear, compareVersions, reforecastVersion } from "@/lib/plan/planVersions";

export function usePlanVersions(year: number) {
  const data = usePlanData(year);
  const next = usePlanData(year + 1); // réglages et hypothèses de l'année suivante (entrées du re-forecast)
  const pi = usePlanInput(next, { version: data.active });
  const [latest, setLatest] = useState<VersionFull | null>(null);
  const [busy, setBusy] = useState(false);
  const rfId = data.activeReforecast?.id ?? null;
  const loadVersion = data.loadVersion;
  useEffect(() => {
    if (!rfId) { setLatest(null); return; }
    let live = true;
    loadVersion(rfId).then((v) => { if (live) setLatest(v); }).catch(() => { if (live) setLatest(null); });
    return () => { live = false; };
  }, [rfId, loadVersion]);

  const canReforecast = !!data.active && !!pi.input && pi.input.asOf.year === year;
  const saveVersion = data.saveVersion; const reload = data.reload;
  const reforecast = useCallback(async (label?: string): Promise<SaveResult | null> => {
    if (!data.active || !pi.input || pi.input.asOf.year !== year) return null;
    setBusy(true);
    try {
      const result = computePlan(pi.input);
      const v = reforecastVersion(result, data.active, { settingsSnapshot: (next.settings?.settings ?? {}) as Record<string, unknown>, overrides: pi.input.overrides, label });
      if (!v) return null;
      const r = await saveVersion(v);
      if (r.ok) await reload();
      return r;
    } finally { setBusy(false); }
  }, [data.active, pi.input, year, next.settings, saveVersion, reload]);

  const comparison = useMemo(() => (data.active ? compareVersions(data.active, latest && latest.id === rfId ? latest : null, pi.input ? actualsByYear(pi.input.actuals) : {}) : null),
    [data.active, latest, rfId, pi.input]);

  return { versions: data.versions, plan: data.active, latestReforecast: latest && latest.id === rfId ? latest : null, canReforecast, reforecast, busy, comparison,
    ready: data.ready && (!data.active || pi.ready), error: data.error ?? pi.error ?? null };
}
export type PlanVersionsState = ReturnType<typeof usePlanVersions>;
