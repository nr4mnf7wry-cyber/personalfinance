"use client";

// Fiche fiscale : rassemble profil, paramètres et données des autres modules, puis recalcule
// automatiquement (moteur pur). Chaque nouveau résultat est comparé au dernier calcul enregistré
// (journal « ce qui a changé »). Le profil est enregistré automatiquement (chiffré côté serveur).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { errorOf, getJson, sendJson } from "@/lib/api";
import { canAutosave, docLoadError, docLoadMessage, docLoadOf, type DocLoad } from "@/lib/docLoad";
import { useDebounced } from "@/lib/hooks/useDebounced";
import { useSalaryLedger } from "@/lib/hooks/useSalaryLedger";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { buildAppData, withLinkedData, budgetNetIncome } from "@/lib/tax/appData";
import { diffResults, summarize, hashInputs } from "@/lib/tax/engine";
import type { InterestLine } from "@/lib/tax/investments";
import { rankOpportunities } from "@/lib/tax/opportunities";
import { emptyProfile, type TaxProfile } from "@/lib/tax/profile";
import { profileFromSalary } from "@/lib/tax/salary";
import { useTaxCompute } from "@/lib/tax/useTaxCompute";

type Change = { label: string; before: number | null; after: number | null; delta: number };
export type SaveState = "idle" | "saving" | "saved" | "error" | "nokey";

// Empreinte du dernier calcul journalisé, par année : pas de nouvel envoi à chaque visite si rien n'a changé
const sentHash = new Map<number, string>();
export function useTaxSheet(year: number) {
  const s = useWealthSnapshot();
  const toast = useToast();
  // null = pas encore lu ; une lecture en échec est une erreur affichée (jamais « aucun intérêt »)
  const [interest, setInterest] = useState<InterestLine[] | null>(null);
  const [interestError, setInterestError] = useState<string | null>(null);
  // Lecture du profil enregistré : absent / lu / en échec / illisible (lib/docLoad.ts). Jamais d'écriture sur un profil non lu.
  const [load, setLoadState] = useState<DocLoad<TaxProfile>>({ status: "loading" });
  const loadRef = useRef<DocLoad<TaxProfile>>({ status: "loading" });
  const setLoad = (l: DocLoad<TaxProfile>) => { loadRef.current = l; setLoadState(l); };
  const stored = load.status === "ok" ? load.doc : load.status === "absent" ? null : undefined;
  const [profile, setProfileState] = useState<TaxProfile | null>(null);
  const [prefilled, setPrefilled] = useState<Set<string>>(new Set());
  const [encryption, setEncryption] = useState(true);
  const [save, setSave] = useState<{ state: SaveState; at: Date | null; error?: string }>({ state: "idle", at: null });
  const [lastRun, setLastRun] = useState<{ at: Date | null; changes: Change[] }>({ at: null, changes: [] });
  const [oppStates, setOppStates] = useState<Record<string, string>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevRun = useRef<any>(undefined);
  const lastHash = useRef<string | null>(null);

  const loadInterest = useCallback(() => getJson<InterestLine[]>("/api/interest").then((x) => { setInterest(x); setInterestError(null); })
    .catch((e: Error) => setInterestError(`Intérêts indisponibles : ${e.message}`)), []);
  useEffect(() => { loadInterest(); }, [loadInterest]);
  const loadProfile = useCallback(() => {
    setLoad({ status: "loading" }); setProfileState(null);
    getJson(`/api/tax/profile?annee=${year}`).then((d) => { setEncryption(d?.encryption !== false); setLoad(docLoadOf<TaxProfile>(d, "profile")); })
      .catch((e) => setLoad(docLoadError(e)));
  }, [year]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    prevRun.current = undefined; lastHash.current = null;
    loadProfile();
    getJson(`/api/tax/runs?annee=${year}`).then((d) => { prevRun.current = d.last ?? null; if (d.last) { lastHash.current = d.last.inputHash; setLastRun({ at: new Date(d.last.createdAt), changes: d.last.changes ?? [] }); } }).catch(() => { prevRun.current = null; });
    getJson(`/api/tax/opportunities?annee=${year}`, {}).then(setOppStates).catch(() => {});
  }, [year, loadProfile]);

  const params = s.taxParams as any[];
  const app = useMemo(() => s.loading || interest === null ? null : buildAppData({ transactions: s.transactions as any[], instruments: s.instruments as any[], dividends: s.dividends as any[], histories: s.histories as any, rates: s.rates, debts: s.debts as any[], entries: s.entriesAll as any[], employer: s.employer, listedMarketValue: s.listedMarketValue, listedInvestedCapital: s.listedInvestedCapital }, interest, params, year),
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
    if (!canAutosave(loadRef.current)) return; // profil non lu (erreur ou illisible) : rien n'est écrasé
    setProfileState(next);
    if (!encryption) { setSave({ state: "nokey", at: null }); return; }
    if (timer.current) clearTimeout(timer.current);
    setSave((x) => ({ ...x, state: "saving" }));
    timer.current = setTimeout(async () => {
      const r = await sendJson("/api/tax/profile", "PUT", { incomeYear: year, profile: next }).catch(() => null);
      if (r?.ok) setSave({ state: "saved", at: new Date() });
      else setSave({ state: "error", at: null, error: await errorOf(r, "Enregistrement impossible") });
    }, 700);
  }, [encryption, year]);

  // Recalcul 400 ms après la dernière frappe (le champ, lui, suit chaque frappe ; l'enregistrement a son propre délai).
  // Le premier profil est pris tout de suite : pas d'attente au chargement.
  const debounced = useDebounced(profile, 400);
  const calcProfile = debounced ?? profile;
  const calculating = profile !== calcProfile;
  // Salaire mensuel (Saisie / fiches de paie) : complète les champs salariés VIDES du profil, jamais ceux que vous avez saisis
  const salary = useSalaryLedger(year);
  const linked = useMemo(() => {
    if (!calcProfile || !app) return null;
    const out = withLinkedData(calcProfile, app);
    if (salary.ledger) out.profile.persons.forEach((pp, i) => {
      const e = pp.employee; if (!e) return;
      const s = profileFromSalary(salary.ledger!.lines, params, year, i); if (!s) return;
      if (e.grossTaxable == null && s.grossTaxable != null) {
        e.grossTaxable = s.grossTaxable; e.monthsCovered = s.monthsCovered; out.linked.add(`p${i}.gross`);
        if (e.socialContrib == null && s.socialContrib != null) { e.socialContrib = s.socialContrib; out.linked.add(`p${i}.ssc`); }
        if (e.withholding == null && s.withholding != null) { e.withholding = s.withholding; out.linked.add(`p${i}.withholding`); }
      }
    });
    return out;
  }, [calcProfile, app, salary.ledger, params, year]);
  // Moteur fiscal dans un Web Worker, mémorisé par empreinte des entrées (lib/tax/useTaxCompute.ts)
  const tax = useTaxCompute(linked?.profile ?? null, params, year, app);
  const result = tax.result;
  const opportunities = useMemo(() => (result ? rankOpportunities(tax.opportunities, oppStates) : []), [result, tax.opportunities, oppStates]);

  // Journal des calculs : un nouvel enregistrement quand les entrées changent
  useEffect(() => {
    if (!result || !linked || !app || prevRun.current === undefined || !encryption) return;
    const hash = hashInputs({ p: linked.profile, app, n: params.length, c: params.map((p: any) => `${p.key}${p.value}${p.status}`).join("|") });
    if (hash === lastHash.current || sentHash.get(year) === hash) return; // déjà journalisé (cette page ou une visite précédente)
    const changes = diffResults(prevRun.current?.summary ?? null, result);
    const summary = summarize(result);
    lastHash.current = hash; sentHash.set(year, hash);
    sendJson("/api/tax/runs", "POST", { incomeYear: year, inputHash: hash, summary, changes })
      .then(async (r) => { if (!r.ok) throw new Error(await errorOf(r, "Erreur")); return r.json(); })
      .then((d) => { if (d.createdAt) { setLastRun({ at: new Date(d.createdAt), changes: prevRun.current ? changes : [] }); prevRun.current = { summary, changes, inputHash: hash }; } })
      .catch(() => {
        // pas journalisé : sera renvoyé au prochain calcul, et signalé (le journal « ce qui a changé » serait incomplet)
        lastHash.current = null; sentHash.delete(year);
        toast("Journal des calculs non enregistré.", "error");
      });
  }, [result, linked, app, params, year, encryption]); // eslint-disable-line react-hooks/exhaustive-deps

  const setOppState = useCallback(async (key: string, status: "done" | "ignored" | null) => {
    let before: string | undefined;
    setOppStates((x) => { before = x[key]; const n = { ...x }; if (status) n[key] = status; else delete n[key]; return n; });
    const r = await sendJson("/api/tax/opportunities", "PUT", { incomeYear: year, key, status }).catch(() => null);
    if (r?.ok) return;
    // échec : statut précédent rétabli + message
    setOppStates((x) => { const n = { ...x }; if (before) n[key] = before; else delete n[key]; return n; });
    toast(await errorOf(r, "Statut non enregistré."), "error");
  }, [year, toast]);

  return {
    snapshot: s, loading: s.loading || stored === undefined || !profile || !app, error: s.error ?? docLoadMessage(load, "profil fiscal") ?? salary.loadError ?? s.taxParamsError ?? interestError,
    profile, setProfile, calculating: calculating || tax.busy, salary, linked: linked?.linked ?? new Set<string>(), prefilled, app, params, result, opportunities, oppStates, setOppState,
    save, encryption, lastRun, budgetIncome: budgetNetIncome(s.entriesAll as any[], year), refreshInterest: loadInterest, refresh: () => { s.refresh(); loadInterest(); if (!canAutosave(load)) loadProfile(); if (salary.loadError) salary.reload(); },
  };
}
export type TaxSheet = ReturnType<typeof useTaxSheet>;
