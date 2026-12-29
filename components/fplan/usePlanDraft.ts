"use client";
// Brouillon du plan affiché : modifications de cellules et choix par ligne (méthode d'atterrissage, répartition) posés
// sur les entrées assemblées (usePlanInput). Chaque modification indique les lignes touchées → recalcul incrémental
// dans le worker ; si les entrées de base changent (données, hypothèses, événements), recalcul complet.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Changed, PlanInput } from "@/lib/fplan/computePlan";
import type { LineKey, Override, PlanLine } from "@/lib/fplan/types";

type Patch = Partial<Pick<PlanLine, "method" | "methodOverridden" | "phasing">>;
type Edits = { key: string; overrides: Override[]; patches: Record<LineKey, Patch>; changed: Changed | null; base: PlanInput | null; dirty: boolean;
  /** lignes ajoutées à la main (années futures) et lignes retirées */ added: PlanLine[]; removed: LineKey[] };

export function usePlanDraft(base: PlanInput | null, versionKey: string) {
  const [edits, setEdits] = useState<Edits | null>(null);
  const baseRef = useRef(base); baseRef.current = base;
  useEffect(() => {
    if (base && (!edits || edits.key !== versionKey)) setEdits({ key: versionKey, overrides: base.overrides, patches: {}, changed: null, base: null, dirty: false, added: [], removed: [] });
  }, [base, versionKey, edits]);
  const live = edits && edits.key === versionKey ? edits : null;

  const input = useMemo<PlanInput | null>(() => {
    if (!base || !live) return null;
    let lines = Object.keys(live.patches).length ? base.lines.map((l) => (live.patches[l.key] ? { ...l, ...live.patches[l.key] } : l)) : base.lines;
    if (live.added.length || live.removed.length) lines = [...lines, ...live.added.filter((a) => !lines.some((l) => l.key === a.key))].filter((l) => !live.removed.includes(l.key));
    return { ...base, overrides: live.overrides, lines };
  }, [base, live]);
  // `changed` ne vaut que pour la transition depuis les entrées de base de la dernière modification
  const changed = live && live.base === base ? live.changed : null;

  const setOverrides = useCallback((next: Override[] | ((o: Override[]) => Override[]), lines: LineKey[]) => {
    setEdits((e) => (e ? { ...e, overrides: typeof next === "function" ? next(e.overrides) : next, changed: { lines }, base: baseRef.current, dirty: true } : e));
  }, []);
  const patchLine = useCallback((key: LineKey, p: Patch) => {
    setEdits((e) => (e ? { ...e, patches: { ...e.patches, [key]: { ...(e.patches[key] ?? {}), ...p } }, changed: { lines: [key] }, base: baseRef.current, dirty: true } : e));
  }, []);
  // Ajout / retrait d'une ligne : recalcul complet (changed null)
  const addLine = useCallback((l: PlanLine) => {
    setEdits((e) => (e ? { ...e, added: [...e.added.filter((x) => x.key !== l.key), l], removed: e.removed.filter((k) => k !== l.key), changed: null, base: baseRef.current, dirty: true } : e));
  }, []);
  const removeLine = useCallback((key: LineKey) => {
    setEdits((e) => (e ? { ...e, added: e.added.filter((x) => x.key !== key), removed: [...e.removed, key], overrides: e.overrides.filter((o) => o.line !== key), changed: null, base: baseRef.current, dirty: true } : e));
  }, []);
  const reset = useCallback(() => { if (baseRef.current) setEdits({ key: versionKey, overrides: baseRef.current.overrides, patches: {}, changed: null, base: null, dirty: false, added: [], removed: [] }); }, [versionKey]);
  const markSaved = useCallback(() => setEdits((e) => (e ? { ...e, dirty: false } : e)), []);
  return { input, changed, overrides: live?.overrides ?? [], dirty: !!live?.dirty, setOverrides, patchLine, addLine, removeLine, reset, markSaved };
}
export type PlanDraft = ReturnType<typeof usePlanDraft>;
