"use client";

// Fiche fiscale : rassemble profil, paramètres et données des autres modules, puis recalcule
// automatiquement (moteur pur). Chaque nouveau résultat est comparé au dernier calcul enregistré
// (journal « ce qui a changé »). Le profil est enregistré automatiquement (chiffré côté serveur).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { emptyProfile, type TaxProfile } from "@/lib/taxProfile";
import { buildAppData, withLinkedData, budgetNetIncome } from "@/lib/taxAppData";
import { computeTax, diffResults, summarize, hashInputs } from "@/lib/taxEngine";
import { findOpportunities, rankOpportunities } from "@/lib/taxOpportunities";
import type { InterestLine } from "@/lib/belgianTax";

type Change = { label: string; before: number | null; after: number | null; delta: number };
export type SaveState = "idle" | "saving" | "saved" | "error" | "nokey";

export function useTaxSheet(year: number) {
  const s = useWealthSnapshot();
  const [interest, setInterest] = useState<InterestLine[]>([]);
  const [stored, setStored] = useState<TaxProfile | null | undefined>(undefined);
  const [profile, setProfileState] = useState<TaxProfile | null>(null);
  const [prefilled, setPrefilled] = useState<Set<string>>(new Set());
  const [encryption, setEncryption] = useState(true);
  const [save, setSave] = useState<{ state: SaveState; at: Date | null; error?: string }>({ state: "idle", at: null });
  const [lastRun, setLastRun] = useState<{ at: Date | null; changes: Change[] }>({ at: null, changes: [] });
  const [oppStates, setOppStates] = useState<Record<string, string>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevRun = useRef<any>(undefined);
  const lastHash = useRef<string | null>(null);

  const loadInterest = useCallback(() => fetch("/api/interest").then((r) => (r.ok ? r.json() : [])).then(setInterest).catch(() => {}), []);
  useEffect(() => { loadInterest(); }, [loadInterest]);
  useEffect(() => {
    setStored(undefined); setProfileState(null); prevRun.current = undefined; lastHash.current = null;
    fetch(`/api/tax/profile?annee=${year}`).then((r) => r.json()).then((d) => { setEncryption(d.encryption !== false); setStored(d.profile ?? null); }).catch(() => setStored(null));
    fetch(`/api/tax/runs?annee=${year}`).then((r) => r.json()).then((d) => { prevRun.current = d.last ?? null; if (d.last) { lastHash.current = d.last.inputHash; setLastRun({ at: new Date(d.last.createdAt), changes: d.last.changes ?? [] }); } }).catch(() => { prevRun.current = null; });
    fetch(`/api/tax/opportunities?annee=${year}`).then((r) => (r.ok ? r.json() : {})).then(setOppStates).catch(() => {});
  }, [year]);

  const params = s.taxParams as any[];
  const app = useMemo(() => s.loading ? null : buildAppData({ transactions: s.transactions as any[], instruments: s.instruments as any[], dividends: s.dividends as any[], histories: s.histories as any, rates: s.rates, debts: s.debts as any[], entries: s.entriesAll as any[], employer: s.employer, listedMarketValue: s.listedMarketValue, listedInvestedCapital: s.listedInvestedCapital }, interest, params, year),
    [s.loading, s.transactions, s.instruments, s.dividends, s.histories, s.rates, s.debts, s.entriesAll, s.employer, s.listedMarketValue, s.listedInvestedCapital, interest, params, year]);

  // Profil initial : enregistré, sinon pré-rempli depuis les modules (à confirmer)
  useEffect(() => {
    if (stored === undefined || !app || profile) return;
    if (stored) { setProfileState(stored); return; }
    const p = emptyProfile(); const pre = new Set<string>();
    for (const l of app.loans.filter((l) => l.type === "house" || l.type === "real_estate_investment")) {
      p.mortgages.push({ label: l.label, debtId: l.debtId, propertyIndex: null, contractYear: l.startYear, interestPaid: null, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null });
      pre.add(`m${p.mortgages.length - 1}`);
    }
    for (const l of app.loans.filter((l) => l.type === "car")) { p.vehicles.push({ label: l.label, annualTax: null, registrationTax: null }); pre.add(`v${p.vehicles.length - 1}`); }
    setPrefilled(pre); setProfileState(p);
  }, [stored, app, profile]);

  const setProfile = useCallback((next: TaxProfile) => {
    setProfileState(next);
    if (!encryption) { setSave({ state: "nokey", at: null }); return; }
    if (timer.current) clearTimeout(timer.current);
    setSave((x) => ({ ...x, state: "saving" }));
    timer.current = setTimeout(async () => {
      const r = await fetch("/api/tax/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ incomeYear: year, profile: next }) }).catch(() => null);
      if (r?.ok) setSave({ state: "saved", at: new Date() });
      else setSave({ state: "error", at: null, error: (await r?.json().catch(() => null))?.error ?? "Enregistrement impossible" });
    }, 700);
  }, [encryption, year]);

  const linked = useMemo(() => (profile && app ? withLinkedData(profile, app) : null), [profile, app]);
  const result = useMemo(() => (linked && app ? computeTax(linked.profile, params, year, app) : null), [linked, app, params, year]);
  const opportunities = useMemo(() => (linked && app && result ? rankOpportunities(findOpportunities(linked.profile, params, year, app, result), oppStates) : []), [linked, app, result, params, year, oppStates]);

  // Journal des calculs : un nouvel enregistrement quand les entrées changent
  useEffect(() => {
    if (!result || !linked || !app || prevRun.current === undefined || !encryption) return;
    const hash = hashInputs({ p: linked.profile, app, n: params.length, c: params.map((p: any) => `${p.key}${p.value}${p.status}`).join("|") });
    if (hash === lastHash.current) return;
    const changes = diffResults(prevRun.current?.summary ?? null, result);
    const summary = summarize(result);
    lastHash.current = hash;
    fetch("/api/tax/runs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ incomeYear: year, inputHash: hash, summary, changes }) })
      .then((r) => r.json()).then((d) => { if (d.createdAt) { setLastRun({ at: new Date(d.createdAt), changes: prevRun.current ? changes : [] }); prevRun.current = { summary, changes, inputHash: hash }; } }).catch(() => {});
  }, [result, linked, app, params, year, encryption]);

  const setOppState = useCallback(async (key: string, status: "done" | "ignored" | null) => {
    setOppStates((x) => { const n = { ...x }; if (status) n[key] = status; else delete n[key]; return n; });
    await fetch("/api/tax/opportunities", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ incomeYear: year, key, status }) }).catch(() => {});
  }, [year]);

  return {
    snapshot: s, loading: s.loading || stored === undefined || !profile || !app, error: s.error,
    profile, setProfile, linked: linked?.linked ?? new Set<string>(), prefilled, app, params, result, opportunities, oppStates, setOppState,
    save, encryption, lastRun, budgetIncome: budgetNetIncome(s.entriesAll as any[], year), refreshInterest: loadInterest, refresh: s.refresh,
  };
}
export type TaxSheet = ReturnType<typeof useTaxSheet>;
