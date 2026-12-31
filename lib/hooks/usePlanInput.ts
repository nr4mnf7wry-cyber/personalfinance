"use client";
// Entrées du plan pluriannuel (PlanInput) d'une année de plan, réunies depuis les données existantes :
//  saisies et soldes (useWealthSnapshot : mois complets = soldes confirmés), catégories et piliers, charges fixes,
//  lignes datées et dépenses prévues (/api/fplan/inputs, lecture seule), registre de salaire N-1 et N (useSalaryLedger),
//  résultat fiscal (dernier calcul de Fiscalité, /api/tax/runs), objectifs et projets (useGoalsDataFrom : cible et
//  montant actuel), dividendes, hypothèses partagées et allocation actuelle du portefeuille, réglages / hypothèses /
//  événements (usePlanData), plafond d'épargne-pension (/api/fplan/settings), réserve = liquidités du dernier solde,
//  dettes, et salaire planifié partagé par un membre du ménage (module « plan »).
//  Assemblage pur : lib/plan/buildPlanInput.ts (testé). Source en échec → lignes absentes + drapeau, jamais 0.
import { useEffect, useMemo, useState } from "react";
import { getJson } from "@/lib/api";
import type { FixedCost } from "@/lib/calendar/fixedCosts";
import { useCouple } from "@/lib/couple/client";
import { bothSince, type EntryLike } from "@/lib/couple/coverage";
import { COMMON_SHARE, planLineOwner } from "@/lib/couple/viewRows";
import { debtRemaining } from "@/lib/finance/metrics";
import type { DayRow } from "@/lib/fplan/adapters";
import { planSettingsOf } from "@/lib/fplan/settings";
import type { PlanSettings } from "@/lib/fplan/types";
import { portfolioAllocation } from "@/lib/hooks/useGoalProbability";
import { useGoalsDataFrom } from "@/lib/hooks/useGoalsData";
import type { PlanData, VersionFull } from "@/lib/hooks/usePlanData";
import { useSalaryLedger } from "@/lib/hooks/useSalaryLedger";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { asOfFor, buildPlanInput, type PartnerPlan, type PlanInputRaw, type PlannedRow } from "@/lib/plan/buildPlanInput";

export { buildPlanInput } from "@/lib/plan/buildPlanInput";
export type { BuiltPlanInput, InputFlag, PlanInputRaw } from "@/lib/plan/buildPlanInput";

type TaxRun = { last: { createdAt: string; summary: { result: number; complete?: boolean; people?: Record<string, number> } } | null; agreed?: boolean };
type Loaded<T> = { status: "loading" } | { status: "ok"; value: T } | { status: "error" };
const valueOf = <T,>(l: Loaded<T>): T | null => (l.status === "ok" ? l.value : null);
function useLoad<T>(url: string | null): Loaded<T> {
  const [s, setS] = useState<Loaded<T>>({ status: "loading" });
  useEffect(() => {
    if (!url) return;
    let live = true; setS({ status: "loading" });
    getJson<T>(url).then((value) => { if (live) setS({ status: "ok", value }); }).catch(() => { if (live) setS({ status: "error" }); });
    return () => { live = false; };
  }, [url]);
  return s;
}
const MC = { runs: 400, seed: 42 };

/** Entrées du plan de `data.planYear`. `version` : version affichée (méthodes, répartitions et modifications reprises). */
export function usePlanInput(data: PlanData, opts: { version?: Pick<VersionFull, "lines"> | null } = {}) {
  const s = useWealthSnapshot();
  const g = useGoalsDataFrom(s);
  // Compte à deux : le plan est le même pour les deux. Les fiches de paie, privées, n'y entrent pas : les revenus
  // viennent de la saisie, par prénom.
  const { couple, view } = useCouple();
  const portfolio = useMemo(() => portfolioAllocation(g), [s.portfolio, s.instruments]); // eslint-disable-line react-hooks/exhaustive-deps
  const [today] = useState(() => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() + 1 }; });
  const planYear = data.planYear; const N = planYear - 1;
  const settings: PlanSettings | null = useMemo(() => (data.settings ? planSettingsOf(data.settings.settings) : null), [data.settings]);
  const H = settings?.horizon ?? 5;
  const fixedCosts = useLoad<FixedCost[]>("/api/fixed-costs");
  const inputs = useLoad<{ days: DayRow[]; planned: PlannedRow[] }>(`/api/fplan/inputs?from=${N - 1}-01&to=${N + H}-12`);
  // Impôt du couple : seulement si les deux ont donné leur accord (`agreed` faux sinon) ; vue d'un prénom : sa déclaration, ou la moitié de la commune
  const runs = (y: number) => `/api/tax/runs?annee=${y}${couple ? "&deux=1" : ""}`;
  const taxN = useLoad<TaxRun>(runs(N)), taxN1 = useLoad<TaxRun>(runs(N + 1));
  const shared = useLoad<{ members: { id: string; name: string; data: { plan?: PartnerPlan["plan"] } }[] }>("/api/household/shared-data");
  const ledN1 = useSalaryLedger(N - 1), ledN = useSalaryLedger(N);

  const settled = [fixedCosts, inputs, taxN, taxN1, shared].every((x) => x.status !== "loading");
  const ledgersSettled = (ledN1.ready || !!ledN1.loadError) && (ledN.ready || !!ledN.loadError);
  const ready = data.ready && !!settings && !s.loading && !g.loading && settled && ledgersSettled;
  const version = opts.version ?? null;

  const built = useMemo(() => {
    if (!ready || !settings || !asOfFor(planYear, today)) return null;
    const tax: PlanInputRaw["taxResults"] = {};
    for (const [y, t] of [[N, taxN], [N + 1, taxN1]] as const) { const v = valueOf(t); // seul un calcul complet sert d'hypothèse : un profil incomplet donne « 0 » qui n'est pas un résultat
      if (v?.last) tax[y] = { value: v.last.summary.complete === true ? (view ? v.last.summary.people?.[view] ?? v.last.summary.result * COMMON_SHARE : v.last.summary.result) : null, date: String(v.last.createdAt).slice(0, 10) }; }
    const member = valueOf(shared)?.members.find((m) => m.data?.plan);
    const pension = data.settings?.pension;
    const raw: PlanInputRaw = {
      planYear, today, settings, drivers: data.drivers?.drivers ?? [], events: data.events ?? [],
      entries: s.error ? null : (s.entriesCommon as PlanInputRaw["entries"]), balances: s.error ? null : (s.balancesCapped as PlanInputRaw["balances"]),
      categories: s.error ? null : (s.categories as PlanInputRaw["categories"]),
      days: valueOf(inputs)?.days ?? null, planned: valueOf(inputs)?.planned ?? null, fixedCosts: valueOf(fixedCosts),
      ledgers: couple ? { n1: null, n: null } : ledN1.loadError || ledN.loadError ? null : { n1: ledN1.ledger, n: ledN.ledger },
      goals: g.error ? null : g.plans.map((p) => ({ row: p.goal, target: p.input.target ?? null, current: p.input.current ?? null })),
      dividends: s.error ? null : (s.dividends as PlanInputRaw["dividends"]), rates: s.rates,
      taxResults: tax, version,
      assumptions: { assets: g.assumptions.assets, inflationPct: g.assumptions.inflationPct }, portfolio,
      reserveNow: s.liquidBalance ?? null,
      pension: pension ? { year: planYear, value: pension.ok ? pension.value : null } : null,
      debts: s.error ? null : (s.debts as any[]).map((d) => ({ id: String(d.id), remaining: Math.round(debtRemaining([d]) * 100) / 100 })),
      partner: member ? { id: member.id, name: member.name, plan: member.data.plan ?? null } : null,
      bothSince: couple && !s.error ? bothSince(s.entriesCommon as EntryLike[], s.categories as { group: string; name: string; ownerId?: string | null }[], couple.members.map((m) => m.id), couple.from) : null,
      monteCarlo: MC,
    };
    const out = buildPlanInput(raw);
    if (out && couple && tax[N]?.value == null && !out.flags.some((f) => f.code === "tax_unknown")) out.flags.push({ code: "tax_private", label: "Régularisation d'impôt non comprise" });
    return out;
  }, [couple, view, ready, settings, planYear, today, N, taxN, taxN1, shared, data.settings, data.drivers, data.events, s.error, s.entriesCommon, s.balancesCapped, s.categories,
    inputs, fixedCosts, ledN1.loadError, ledN.loadError, ledN1.ledger, ledN.ledger, g.error, g.plans, s.dividends, s.rates, version, g.assumptions.assets,
    g.assumptions.inflationPct, portfolio, s.liquidBalance, s.debts]);

  // Compte à deux : à qui est chaque revenu du plan (repère devant la ligne)
  const owners = useMemo(() => {
    if (!couple || !built) return undefined;
    const revenue = new Map((s.categories as { group: string; name: string; ownerId?: string | null }[]).filter((c) => c.group === "revenus").map((c) => [c.name, c.ownerId ?? null]));
    return new Map(built.input.lines.filter((l) => l.group === "revenus").map((l) => [l.key, planLineOwner(l, { revenue })]));
  }, [couple, built, s.categories]);

  return { owners, built, goals: g, input: built?.input ?? null, alias: built?.alias ?? {}, flags: built?.flags ?? [], readOnly: built?.readOnly ?? [], ready, error: data.error ?? s.error ?? null, planYear, baseYear: N };
}
export type PlanInputState = ReturnType<typeof usePlanInput>;
