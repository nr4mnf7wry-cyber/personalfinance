"use client";
// Contexte léger du calendrier : catégories (avec pilier), projets, comptes, objectif d'épargne prévu (Objectifs).
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Cat, SheetGoal } from "@/components/calendar/EntrySheet";
import { errorOf, getJson, peekJson, sendJson } from "@/lib/api";
import { plannedAllocations } from "@/lib/flux/flow";

export type CtxGoal = { id: string; name: string; type: string; status: string; archived: boolean; monthlyPlanned: number | null; fundingSource: string | null; lines: { id: string; name: string }[];
  contributionDay?: number | null; contributionOverrides?: Record<string, { day?: number; unscheduled?: boolean }> | null };
type Goal = CtxGoal;

export function useCalendarContext() {
  const [cats, setCats] = useState<Cat[]>(() => peekJson("/api/categories") ?? []); const [goals, setGoals] = useState<Goal[] | null>(() => peekJson("/api/goals") ?? null); const [accounts, setAccounts] = useState<{ id: string; name: string }[]>(() => peekJson("/api/accounts") ?? []);
  const load = useCallback(() =>
    Promise.all([getJson<Cat[]>("/api/categories", []), getJson<Goal[]>("/api/goals", []), getJson<{ id: string; name: string }[]>("/api/accounts", [])])
      .then(([c, g, a]) => { setCats(c); setGoals(g); setAccounts(a); }).catch(() => setGoals([])), []);
  useEffect(() => { load(); }, [load]);
  /** Nouvelle catégorie depuis la saisie ; `ownerId` : à qui est ce revenu (compte à deux). */
  const createCategory = useCallback(async (group: string, name: string, ownerId?: string | null): Promise<Cat | string> => {
    const r = await sendJson("/api/categories", "POST", { group, name, ...(ownerId !== undefined ? { ownerId } : {}) }).catch(() => null);
    if (!r?.ok) return errorOf(r, "Catégorie non créée");
    const c = (await r.json()) as Cat; setCats((l) => [...l, c]); return c;
  }, []);
  const projects: SheetGoal[] = useMemo(() => (goals ?? []).filter((g) => g.type === "project" && !g.archived && g.status !== "closed").map((g) => ({ id: g.id, name: g.name, lines: g.lines })), [goals]);
  // Objectif d'épargne du mois = versements prévus des objectifs actifs (tous financements : c'est ce que vous voulez mettre de côté)
  const plannedSavings = useMemo(() => {
    if (goals == null) return null;
    const all = (goals ?? []).filter((g) => !g.archived && g.status !== "closed" && (g.monthlyPlanned ?? 0) > 0);
    return all.length ? Math.round(all.reduce((a, g) => a + (g.monthlyPlanned ?? 0), 0) * 100) / 100 : null;
  }, [goals]);
  const activeGoals = useMemo(() => plannedAllocations((goals ?? []).map((g) => ({ ...g, monthlyPlanned: g.monthlyPlanned }))), [goals]);
  return { cats, createCategory, goals: goals ?? [], setGoals, projects, accounts, plannedSavings, activeGoals, ready: goals != null, reload: load };
}
