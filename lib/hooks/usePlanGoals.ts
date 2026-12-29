"use client";
// Objectifs et projection d'après le plan pluriannuel : le plan est la SEULE entrée des objectifs (financé par année, année
// d'atteinte, probabilité, statut, écart, options — lib/fplan/goalOutcomes, via computePlan dans le worker du plan).
// Année du plan lue : lib/plan/goalPlanYear (plan actif de l'an prochain, sinon de l'année en cours, sinon plan de référence).
// Version active (si elle existe) : ses méthodes, répartitions et modifications sont reprises (usePlanInput).
import { createElement, useEffect, useMemo, useState } from "react";
import type { PlanResult } from "@/lib/fplan/computePlan";
import type { GoalOutcome } from "@/lib/fplan/goalOutcomes";
import { usePlanCompute } from "@/lib/fplan/usePlanCompute";
import { goalView, type GoalView } from "@/lib/goals/verdict";
import { usePlanData, type VersionSummary } from "@/lib/hooks/usePlanData";
import { usePlanInput } from "@/lib/hooks/usePlanInput";
import { goalPlanYear } from "@/lib/plan/planYear";

export type PlanGoals = {
  planYear: number; result: PlanResult | null; outcomes: Map<string, GoalOutcome>; firstYear: number | null;
  active: VersionSummary | null; versions: VersionSummary[] | null; loading: boolean; busy: boolean; error: unknown;
};

const todayYm = () => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() + 1 }; };

export function usePlanGoals(): PlanGoals {
  const [today] = useState(todayYm);
  const [planYear, setPlanYear] = useState(() => goalPlanYear(null, today, null));
  const data = usePlanData(planYear);
  const want = data.versions ? goalPlanYear(data.versions, today, data.settings?.settings.planningMonth ?? null) : planYear;
  useEffect(() => { if (want !== planYear) setPlanYear(want); }, [want, planYear]);
  const pi = usePlanInput(data, { version: data.active });
  const settled = want === planYear;
  const { result, busy } = usePlanCompute(settled ? pi.input : null);
  const outcomes = useMemo(() => new Map((result?.goals ?? []).map((g) => [g.id, g])), [result]);
  const error = data.error ?? pi.error ?? null;
  return { planYear, result, outcomes, firstYear: result?.years[0] ?? null, active: data.activeSummary, versions: data.versions,
    loading: !result && !error && !(pi.ready && !pi.input), busy, error };
}

/**
 * Composant sans rendu qui calcule le plan et remonte le résultat. Monté avec une clé : la changer (après la modification
 * d'un objectif) relit toutes les entrées du plan (cible, date, montant actuel) — usePlanInput lit ses propres données.
 */
export function PlanGoalsLoader({ onChange }: { onChange: (p: PlanGoals) => void }) {
  const p = usePlanGoals();
  useEffect(() => { onChange(p); }, [p.result, p.loading, p.busy, p.error, p.active, p.versions, p.planYear]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
export const planGoalsLoader = (key: number, onChange: (p: PlanGoals) => void) => createElement(PlanGoalsLoader, { key, onChange });
export const EMPTY_PLAN_GOALS: PlanGoals = { planYear: 0, result: null, outcomes: new Map(), firstYear: null, active: null, versions: null, loading: true, busy: false, error: null };

/** Vue « plan » de chaque objectif (statut, année prévue, versements, options). */
export function useGoalViews(plans: { goal: { id: string }; input: { target: number | null; current: number | null } }[], plan: PlanGoals): Map<string, GoalView> {
  return useMemo(() => new Map(plans.map((p) => [p.goal.id, goalView(plan.outcomes.get(p.goal.id), p.input, plan.firstYear)])), [plans, plan.outcomes, plan.firstYear]);
}
