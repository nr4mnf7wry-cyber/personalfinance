"use client";
// Version ACTIVE du plan pour une année (Ce mois, Vue d'ensemble, Saisie) : liste des versions puis la version complète
// (lignes, cellules et répartition mensuelle enregistrées). Léger : aucune donnée de calcul du plan n'est chargée.
// Lecture en échec ou aucun plan actif → version null : les écrans gardent leur comportement sans plan.
import { useEffect, useMemo, useState } from "react";
import { getJson, peekJson } from "@/lib/api";
import { activeVersion, type VersionFull, type VersionSummary } from "@/lib/hooks/usePlanData";

const url = (id: string) => `/api/fplan/versions/${encodeURIComponent(id)}`;
export function useActivePlan(year: number) {
  const [versions, setVersions] = useState<VersionSummary[] | null>(() => peekJson<{ versions: VersionSummary[] }>("/api/fplan/versions")?.versions ?? null);
  const [full, setFull] = useState<VersionFull | null>(() => { const v = versions && activeVersion(versions, year); return v ? peekJson<VersionFull>(url(v.id)) ?? null : null; });
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    getJson<{ versions: VersionSummary[] }>("/api/fplan/versions").then((v) => { if (live) setVersions(v.versions); }).catch(() => { if (live) { setVersions([]); setError(true); } });
    return () => { live = false; };
  }, []);
  const summary = useMemo(() => (versions ? activeVersion(versions, year) : null), [versions, year]);
  const id = summary?.id ?? null;
  useEffect(() => {
    if (!id) { setFull(null); return; }
    let live = true;
    getJson<VersionFull>(url(id)).then((v) => { if (live) setFull(v); }).catch(() => { if (live) { setFull(null); setError(true); } });
    return () => { live = false; };
  }, [id]);
  const version = full && full.id === id ? full : null;
  return { versions, summary, version, ready: versions != null && (!id || version != null || error), error };
}
