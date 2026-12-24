"use client";


import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, cloneElement, useId } from "react";
import { ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend , ReferenceDot } from "recharts";
import { MoneyTooltip, MONEY_AXIS } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import { Note } from "@/components/help/Help";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import Drawer from "@/components/ui/Drawer";
import { fieldBase, inputClass } from "@/components/ui/Field";
import InfoTip from "@/components/ui/InfoTip";
import { PageSkeleton, ErrorState, EmptyState } from "@/components/ui/States";
import { errorOf, getJson, sendJson } from "@/lib/api";
import { ASSET_LABEL, AssetKey, DEFAULT_ASSUMPTIONS, McInput, McOutput, pensionAdvanceTax } from "@/lib/finance/montecarlo";
import { pensionContributionsByYear } from "@/lib/finance/valuation";
import { formatEur, formatNumber, formatPctSmart } from "@/lib/format";
import { useGoalsDataFrom } from "@/lib/hooks/useGoalsData";
import { useMonteCarlo } from "@/lib/hooks/useMonteCarlo";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/planning";
import { ScenarioParams } from "@/lib/schemas/scenarioSchema";
import { getParam } from "@/lib/tax/params";
import { INK, GOLD, SLATE, GRID, TOOLTIP_STYLE, axisEuro } from "@/lib/theme";

type Goal = { id: string; name: string; targetAmount: number; targetDate: string | null; type?: string };
type Saved = { id: string; name: string; params: ScenarioParams };
const KEYS: AssetKey[] = ["equity", "bond", "cash", "real_estate"];
const NOW_Y = new Date().getFullYear();
const eur0 = (v: number) => formatEur(v, 0);

// L'infobulle reste hors du <label> : le libellé doit viser le champ, pas le bouton d'aide
function F({ t, tip, children }: { t: string; tip?: string; children: React.ReactElement }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <span className="text-xs text-muted inline-flex items-center"><label htmlFor={id}>{t}</label>{tip && <InfoTip text={tip} />}</span>
      <div className="mt-1">{cloneElement(children, { id })}</div>
    </div>
  );
}

export default function MonteCarloClient() {
  const s = useWealthSnapshot();
  // Hypothèses (rendement, volatilité, inflation, capacité, hausse des salaires) : le jeu UNIQUE du Plan, partagé avec Objectifs
  const gd = useGoalsDataFrom(s); const A = gd.assumptions; const router = useRouter();
  const run = useMonteCarlo();
  const confirmDialog = useConfirm();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [goalsReady, setGoalsReady] = useState(false);
  const [p, setP] = useState<ScenarioParams | null>(null);
  const [out, setOut] = useState<McOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<"real" | "nominal">("real");
  const [saved, setSaved] = useState<Saved[]>([]);
  const [compare, setCompare] = useState<string[]>([]);
  const [cmp, setCmp] = useState<{ name: string; params: ScenarioParams; out: McOutput }[] | null>(null);
  const [name, setName] = useState("");
  // Épargne inconnue (ni Hypothèses ni mois avec soldes) : champ vide + indication, pas un 0 présenté comme une donnée
  const [savingsTouched, setSavingsTouched] = useState(false);
  // Paramètres ouverts sur ordinateur, repliés sur mobile (décidé au premier rendu : pas de décalage)
  const [isDesktop] = useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 1024px)").matches);
  const [settingsOpen, setSettingsOpen] = useState(isDesktop);

  useEffect(() => {
    setGoalsReady(false);
    getJson("/api/scenarios", []).then(setSaved).catch(() => {});
  }, []);

  // Point de départ et allocation par défaut tirés des calculs partagés de la plateforme
  const defaults = useMemo<ScenarioParams | null>(() => {
    if (s.loading) return null;
    const v: Record<AssetKey, number> = { equity: 0, bond: 0, cash: Math.max(s.liquidBalance ?? 0, 0), real_estate: Math.max(s.privateInvestedValue, 0) };
    for (const it of s.portfolio.items) {
      const val = it.valueEur ?? it.costEur ?? 0;
      const cls = s.instruments.find((i: any) => i.id === it.key)?.assetClass;
      if (cls === "bond") v.bond += val; else if (cls === "cash") v.cash += val; else if (cls === "real_estate") v.real_estate += val;
      else if (cls === "mixed") { v.equity += val / 2; v.bond += val / 2; } else v.equity += val;
    }
    const total = KEYS.reduce((a, k) => a + v[k], 0);
    const alloc = Object.fromEntries(KEYS.map((k) => [k, total > 0 ? Math.round((v[k] / total) * 100) : k === "cash" ? 100 : 0])) as Record<AssetKey, number>;
    const diff = 100 - KEYS.reduce((a, k) => a + alloc[k], 0);
    const big = KEYS.reduce((a, k) => (alloc[k] > alloc[a] ? k : a), "cash" as AssetKey); alloc[big] += diff;
    return {
      startBasis: "net_worth", startValue: Math.round(s.totalWealth), monthlySavings: Math.round(A.savingsCapacity ?? s.avgMonthlySavings ?? 0), savingsGrowthPct: A.salaryGrowthPct, years: 30,
      allocation: alloc, assumptions: A.assets, inflationPct: A.inflationPct, annualCostPct: 0.3, events: [],
      birthYear: null, retirementAge: 65, includePensionTax: true, runs: 5000, seed: 20261220, fixedSeed: true,
    };
  }, [s.loading, s.liquidBalance, s.privateInvestedValue, s.portfolio, s.instruments, s.totalWealth, s.avgMonthlySavings, A.savingsCapacity, A.salaryGrowthPct]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (defaults && !p) setP(defaults); }, [defaults, p]);
  // Objectifs : cibles calculées par le Plan (cible fixe ou calculée), jalons de la projection
  useEffect(() => {
    if (gd.loading) return;
    setGoals(gd.plans.filter((x) => !x.goal.archived && x.goal.status !== "closed" && x.goal.type !== "debt" && (x.input.target ?? 0) > 0)
      .map((x) => ({ id: x.goal.id, name: x.goal.name, targetAmount: x.input.target!, targetDate: x.goal.targetDate, type: x.goal.type })));
    setGoalsReady(true);
  }, [gd.loading, gd.plans]);
  // Hypothèses modifiées (ici ou dans Objectifs) : la projection est relancée
  const aKey = JSON.stringify([A.assets, A.inflationPct]);
  const firstA = useRef(true);
  useEffect(() => { if (firstA.current) { firstA.current = false; return; } if (p && out) simulate(p); }, [aKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Paramètres → entrée du moteur (objectifs, taxe anticipative issue du module fiscal)
  function toInput(sp: ScenarioParams): { input: McInput; notes: string[] } {
    const notes: string[] = [];
    const startValue = sp.startBasis === "net_worth" ? s.totalWealth : sp.startBasis === "gross_assets" ? s.grossAssets : sp.startValue;
    const mcGoals = goals.map((g) => ({ name: g.name, target: g.targetAmount, yearOffset: g.targetDate ? Math.max(new Date(g.targetDate).getFullYear() - NOW_Y, 0) : sp.years }));
    let pensionTax: McInput["pensionTax"] = null;
    if (sp.includePensionTax) {
      const ids = new Set<string>(s.instruments.filter((i: any) => i.isPensionSavings).map((i: any) => i.id));
      if (ids.size && sp.birthYear) {
        const at = sp.birthYear + 60;
        const rate = getParam(s.taxParams, "pension.advance_tax_rate", NOW_Y), fict = getParam(s.taxParams, "pension.fictive_return", NOW_Y);
        if (at < NOW_Y) notes.push("Taxe anticipative : 60 ans déjà atteints, non simulée.");
        else if (!rate.ok || !fict.ok) notes.push("Taxe anticipative non simulée : paramètre fiscal manquant pour l'année en cours.");
        else {
          const byYear = pensionContributionsByYear(s.transactions as any, ids);
          const current = byYear[NOW_Y] ?? byYear[NOW_Y - 1] ?? 0;
          const contribs = Object.entries(byYear).map(([y, a]) => ({ year: Number(y), amount: a }));
          for (let y = NOW_Y + 1; y <= at; y++) contribs.push({ year: y, amount: current });
          const t = pensionAdvanceTax(contribs, at, rate.value, fict.value);
          pensionTax = { yearOffset: at - NOW_Y, amount: t.tax };
          notes.push(`Taxe anticipative de ${rate.value} % en ${at} sur une base de ${eur0(t.base)} (versements au rythme actuel de ${eur0(current)}/an capitalisés à ${fict.value} %) : ${eur0(t.tax)}.`);
        }
      } else if (ids.size) notes.push("Indiquez votre année de naissance pour simuler la taxe anticipative sur l'épargne-pension.");
    }
    return { input: { startValue, monthlySavings: sp.monthlySavings, savingsGrowthPct: sp.savingsGrowthPct, years: sp.years, allocation: sp.allocation, assumptions: A.assets,
      inflationPct: A.inflationPct, annualCostPct: sp.annualCostPct, events: sp.events, goals: mcGoals, pensionTax, runs: sp.runs,
      employerPlan: sp.planMonthlyOwn && sp.planMatchingPct ? { monthlyOwn: sp.planMonthlyOwn, matchingRatioPct: sp.planMatchingPct } : null,
      seed: sp.fixedSeed ? sp.seed : Math.floor(Math.random() * 2 ** 31) }, notes };
  }

  async function simulate(sp = p) {
    if (!sp) return;
    setBusy(true); setErr(null);
    try {
      const o = await run(toInput(sp).input); setOut(o);
      // mémorise les probabilités par objectif pour le signal « objectif compromis »
      if (o.goals.length) sendJson("/api/preferences", "PATCH", { lastSimulation: { at: new Date().toISOString(), goals: o.goals.map((g) => ({ name: g.name, probability: g.probability })) } }).catch(() => {});
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  // première simulation une fois les objectifs chargés (sinon leurs probabilités manqueraient)
  useEffect(() => { if (p && goalsReady && !out && !busy) simulate(p); }, [p, goalsReady]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveScenario() {
    if (!p || !name.trim()) return;
    const r = await sendJson("/api/scenarios", "POST", { name: name.trim(), params: p });
    if (!r.ok) { setErr(await errorOf(r, "Enregistrement impossible")); return; }
    setName(""); setSaved([await r.json(), ...saved]);
  }
  async function removeScenario(id: string) {
    if (!(await confirmDialog({ title: msg("planning.monteCarloClient.supprimer_ce_scenario"), confirmLabel: "Supprimer", danger: true }))) return;
    await sendJson(`/api/scenarios/${id}`, "DELETE"); setSaved(saved.filter((x) => x.id !== id)); setCompare(compare.filter((x) => x !== id));
  }
  async function runCompare() {
    setBusy(true); setErr(null);
    try {
      const list = saved.filter((x) => compare.includes(x.id));
      const res = [];
      for (const sc of list) res.push({ name: sc.name, params: sc.params, out: await run(toInput({ ...sc.params, fixedSeed: true }).input) });
      setCmp(res);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  if (s.loading || !p) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  const { notes } = toInput(p);
  const allocSum = KEYS.reduce((a, k) => a + p.allocation[k], 0);
  const series = out ? out.years.map((y) => {
    const d = view === "real" ? out.real : out.nominal;
    return { label: String(NOW_Y + y), band: [Math.round(d.p10[y]), Math.round(d.p90[y])], P50: Math.round(d.p50[y]), Déterministe: Math.round((view === "real" ? out.deterministic.real : out.deterministic.nominal)[y]) };
  }) : [];
  const last = out ? (view === "real" ? out.real : out.nominal) : null;
  const set = (patch: Partial<ScenarioParams>) => setP({ ...p, ...patch });
  const savingsUnknown = !savingsTouched && A.savingsCapacity == null && s.avgMonthlySavings == null && p.monthlySavings === 0;

  const settingsForm = (
        <form className={`space-y-5 min-w-0 ${isDesktop ? "pt-4" : ""}`} onSubmit={(e) => { e.preventDefault(); simulate(); if (!isDesktop) setSettingsOpen(false); }} aria-label={msg("planning.monteCarloClient.hypotheses_de_la_simulation")}>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><F t="Point de départ">
              <select className={inputClass} value={p.startBasis} onChange={(e) => set({ startBasis: e.target.value as any })}>
                <option value="net_worth">{msg("planning.patrimoineEnsemble.patrimoine_net")}</option>
                <option value="gross_assets">{msg("planning.monteCarloClient.actifs_hors_dettes")}</option>
                <option value="custom">{msg("planning.monteCarloClient.montant_libre")}</option>
              </select></F>
              {p.startBasis !== "custom" && <span className="mt-1 block text-caption text-muted">Montant de départ : <span className="money tabular-nums">{eur0(p.startBasis === "net_worth" ? s.totalWealth : s.grossAssets)}</span>{s.liquidBalance == null && " · solde non saisi : liquidités non comptées"}</span>}</div>
            {p.startBasis === "custom" && <div className="col-span-2"><F t="Montant de départ"><input type="number" className={inputClass} value={p.startValue} onChange={(e) => set({ startValue: Number(e.target.value) || 0 })} /></F></div>}
            <F t="Épargne / mois" tip={msg("planning.monteCarloClient.par_defaut_votre_epargne")}><input type="number" className={inputClass} value={savingsUnknown ? "" : p.monthlySavings} placeholder={savingsUnknown ? "à saisir" : undefined} onChange={(e) => { setSavingsTouched(true); set({ monthlySavings: Number(e.target.value) || 0 }); }} /></F>
            {savingsUnknown && <p className="col-span-2 -mt-2 text-caption text-muted">Aucun mois avec soldes : épargne mensuelle inconnue, simulée sans épargne tant que vous ne la saisissez pas.</p>}
            <F t="Hausse annuelle %"><input type="number" step="0.5" className={inputClass} value={p.savingsGrowthPct} onChange={(e) => set({ savingsGrowthPct: Number(e.target.value) || 0 })} /></F>
            <F t="Horizon (ans)"><input type="number" min="1" max="70" className={inputClass} value={p.years} onChange={(e) => set({ years: Math.max(1, Math.min(70, Number(e.target.value) || 1)) })} /></F>
            <F t="Inflation % / an" tip="Hypothèse partagée avec vos objectifs (Plan › Hypothèses)."><input type="number" step="0.1" className={inputClass} defaultValue={A.inflationPct} key={`inf${A.inflationPct}`} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== A.inflationPct) A.save({ inflationPct: v }); }} /></F>
            <F t="Frais courants % / an" tip={msg("planning.monteCarloClient.frais_des_fonds_et")}><input type="number" step="0.05" min="0" className={inputClass} value={p.annualCostPct} onChange={(e) => set({ annualCostPct: Math.max(0, Number(e.target.value) || 0) })} /></F>
            <F t="Année de naissance"><input type="number" className={inputClass} value={p.birthYear ?? ""} placeholder={msg("planning.monteCarloClient.ex_1990")} onChange={(e) => set({ birthYear: e.target.value ? Number(e.target.value) : null })} /></F>
          </div>

          <details className="text-xs" open={!!p.planMonthlyOwn}>
            <summary className="cursor-pointer text-muted">{msg("planning.monteCarloClient.plan_d_actionnariat_de")}</summary>
            <div className="grid grid-cols-2 gap-3 mt-2">
              <F t="Dont versé via le plan / mois" tip={msg("planning.monteCarloClient.partie_de_votre_epargne")}><input type="number" min="0" className={inputClass} value={p.planMonthlyOwn ?? ""} placeholder="0" onChange={(e) => set({ planMonthlyOwn: e.target.value ? Math.max(0, Number(e.target.value)) : undefined })} /></F>
              <F t="Matching de l'employeur %" tip={msg("planning.monteCarloClient.actions_offertes_en_proportion")}><input type="number" min="0" className={inputClass} value={p.planMatchingPct ?? ""} placeholder="0" onChange={(e) => set({ planMatchingPct: e.target.value ? Math.max(0, Number(e.target.value)) : undefined })} /></F>
            </div>
          </details>

          <fieldset>
            <legend className="text-xs text-muted mb-2">{msg("planning.monteCarloClient.allocation_et_hypotheses_par")}<InfoTip text={msg("planning.monteCarloClient.valeurs_par_defaut_illustratives")} /></legend>
            <div className="grid grid-cols-[minmax(0,1fr)_56px_56px_56px] gap-1.5 items-center text-xs">
              <span /><span className="text-muted text-right">{msg("planning.monteCarloClient.poids")}</span><span className="text-muted text-right">{msg("planning.monteCarloClient.rend")}</span><span className="text-muted text-right">{msg("planning.monteCarloClient.vol")}</span>
              {KEYS.map((k) => (
                <div key={k} className="contents">
                  <span className="text-sm">{ASSET_LABEL[k]}</span>
                  <input aria-label={`Poids ${ASSET_LABEL[k]}`} type="number" min="0" max="100" className={`${inputClass} text-right px-1.5 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`} value={p.allocation[k]} onChange={(e) => set({ allocation: { ...p.allocation, [k]: Number(e.target.value) || 0 } })} />
                  <input aria-label={`Rendement ${ASSET_LABEL[k]}`} type="number" step="0.5" className={`${inputClass} text-right px-1.5 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`} defaultValue={A.assets[k].expectedReturnPct} key={`r${k}${A.assets[k].expectedReturnPct}`} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== A.assets[k].expectedReturnPct) A.save({ assets: { ...(A.stored.assets ?? {}), [k]: { ...A.assets[k], expectedReturnPct: v } } }); }} />
                  <input aria-label={`Volatilité ${ASSET_LABEL[k]}`} type="number" step="0.5" min="0" className={`${inputClass} text-right px-1.5 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`} defaultValue={A.assets[k].volatilityPct} key={`v${k}${A.assets[k].volatilityPct}`} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 0 && v !== A.assets[k].volatilityPct) A.save({ assets: { ...(A.stored.assets ?? {}), [k]: { ...A.assets[k], volatilityPct: v } } }); }} />
                </div>
              ))}
            </div>
            {Math.abs(allocSum - 100) > 0.01 && <p className="text-xs text-negative mt-2" role="alert">L'allocation totalise {allocSum} % : elle doit faire 100 %.</p>}
          </fieldset>

          <fieldset>
            <legend className="text-xs text-muted mb-2">{msg("planning.monteCarloClient.evenements_ponctuels_en_euros")}</legend>
            <ul className="space-y-2">
              {p.events.map((ev, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_48px_80px_auto] gap-1.5 items-center">
                  <input aria-label={msg("planning.estateClient.libelle")} className={inputClass} value={ev.label} onChange={(e) => set({ events: p.events.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                  <input aria-label={msg("planning.monteCarloClient.dans_combien_d_annees")} type="number" min="0" className={`${inputClass} px-1.5`} value={ev.yearOffset} onChange={(e) => set({ events: p.events.map((x, j) => (j === i ? { ...x, yearOffset: Number(e.target.value) || 0 } : x)) })} />
                  <input aria-label={msg("planning.debtsClient.montant")} type="number" className={`${inputClass} px-1.5`} value={ev.amount} onChange={(e) => set({ events: p.events.map((x, j) => (j === i ? { ...x, amount: Number(e.target.value) || 0 } : x)) })} />
                  <button type="button" aria-label={msg("planning.monteCarloClient.retirer_l_evenement")} className="text-muted hover:text-ink px-1" onClick={() => set({ events: p.events.filter((_, j) => j !== i) })}>×</button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {[["Achat immobilier (apport)", 5, -60000], ["Études", 10, -20000], ["Héritage", 15, 50000], ["Pause carrière", 8, -15000]].map(([l, y, a]) => (
                <button key={l as string} type="button" className="text-xs border border-gray-300 rounded-full px-2.5 py-1 hover:bg-gray-50" onClick={() => set({ events: [...p.events, { label: l as string, yearOffset: y as number, amount: a as number }] })}>+ {l as string}</button>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-3 items-end">
            <F t="Simulations"><input type="number" min="100" max="50000" step="1000" className={inputClass} value={p.runs} onChange={(e) => set({ runs: Math.max(100, Math.min(50000, Number(e.target.value) || 100)) })} /></F>
            <label className="flex items-center gap-2 text-sm pb-1.5"><input type="checkbox" className="w-4 h-4 accent-[var(--accent)]" checked={p.fixedSeed} onChange={(e) => set({ fixedSeed: e.target.checked })} />{msg("planning.monteCarloClient.graine_fixe")}</label>
            <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--accent)]" checked={p.includePensionTax} onChange={(e) => set({ includePensionTax: e.target.checked })} />{msg("planning.monteCarloClient.inclure_la_taxe_anticipative")}</label>
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={busy || Math.abs(allocSum - 100) > 0.01}>{busy ? "Calcul…" : "Lancer la simulation"}</Button>
            <Button variant="ghost" onClick={() => { if (defaults) { setP(defaults); simulate(defaults); } }}>{msg("planning.monteCarloClient.reinitialiser")}</Button>
          </div>
        </form>
  );

  return (
    <div className="space-y-10">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-8 items-start">
        {/* -------- Paramètres (panneau repliable ; le résultat vient d'abord) -------- */}
        {isDesktop ? (
          <details className="mc-settings lg:order-2" open={settingsOpen} onToggle={(e) => setSettingsOpen((e.currentTarget as HTMLDetailsElement).open)}>
            <summary className="mc-settings-summary">Paramètres de la simulation</summary>
            {settingsForm}
          </details>
        ) : (
          <>
            <div className="mc-settings flex items-center justify-between gap-3"><span className="text-sm font-semibold text-ink">Paramètres de la simulation</span><Button size="sm" onClick={() => setSettingsOpen(true)} aria-haspopup="dialog">Modifier</Button></div>
            {/* Mobile : paramètres dans une feuille du bas */}
            <Drawer open={settingsOpen} title="Paramètres de la simulation" onClose={() => setSettingsOpen(false)}>{settingsForm}</Drawer>
          </>
        )}

        {/* -------- Résultat -------- */}
        <div className="space-y-6 min-w-0 lg:order-1">
          {out && toInput(p).input.startValue <= 0 && p.monthlySavings <= 0 && (
            <EmptyState title="Rien à projeter pour l'instant" hint="Indiquez votre épargne mensuelle dans les paramètres (ou la capacité d'épargne des Hypothèses) pour lancer la projection."
              action={<Button onClick={() => setSettingsOpen(true)}>Ouvrir les paramètres</Button>} />
          )}
          {err && <ErrorState message={err} />}
          {out && last && !(toInput(p).input.startValue <= 0 && p.monthlySavings <= 0) && (
            <>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-sm text-muted">Valeur médiane dans {p.years} ans ({view === "real" ? "en euros d'aujourd'hui" : "en euros courants"})</p>
                  <p className="text-3xl sm:text-kpi tabular-nums"><Amount value={last.p50[p.years]} digits={0} /></p>
                  <p className="text-xs text-muted tabular-nums">{msg("planning.monteCarloClient.1_chance_sur_10")}<Amount value={last.p10[p.years]} digits={0} />{msg("planning.monteCarloClient.1_sur_10_au")}<Amount value={last.p90[p.years]} digits={0} /></p>
                </div>
                <div role="radiogroup" aria-label={msg("planning.monteCarloClient.unite")} className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-surface text-sm">
                  {(["real", "nominal"] as const).map((v) => <button key={v} role="radio" aria-checked={view === v} onClick={() => setView(v)} className={`px-3 py-1.5 rounded-md ${view === v ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}>{v === "real" ? "Euros d'aujourd'hui" : "Euros courants"}</button>)}
                </div>
              </div>
              <div>
                <LazyChart width="100%" height={300}>
                  <ComposedChart data={series}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: SLATE }} tickLine={false} minTickGap={24} />
                    <YAxis className={MONEY_AXIS} tick={{ fontSize: 11, fill: SLATE }} tickFormatter={axisEuro} width={60} tickLine={false} axisLine={false} />
                    <Tooltip content={<MoneyTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area dataKey="band" name="Fourchette P10–P90" stroke="none" fill={GOLD} fillOpacity={0.18} isAnimationActive={false} />
                    <Line dataKey="P50" name="Médiane (P50)" stroke={INK} strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line dataKey="Déterministe" name="Sans volatilité" stroke={SLATE} strokeDasharray="4 3" strokeWidth={1.25} dot={false} isAnimationActive={false} />
                    {/* Jalons : objectifs à leur date (cible en euros d'aujourd'hui) — clic : ouvre l'objectif */}
                    {view === "real" && goals.filter((g) => g.targetDate && new Date(g.targetDate).getFullYear() - NOW_Y <= p.years).map((g) => (
                      <ReferenceDot key={g.id} x={String(Math.max(NOW_Y, new Date(g.targetDate!).getFullYear()))} y={g.targetAmount} r={6} fill={GOLD} stroke="#fff" strokeWidth={2}
                        style={{ cursor: "pointer" }} onClick={() => router.push(`/plan/objectifs?objectif=${g.id}`)}
                        label={{ value: g.name, position: "top", fontSize: 10, fill: SLATE }} />))}
                  </ComposedChart>
                </LazyChart>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="card p-5">
                  <h3 className="text-sm font-semibold mb-3">{msg("planning.monteCarloClient.probabilite_d_atteindre_vos")}<InfoTip text={msg("planning.monteCarloClient.part_des_simulations_ou")} /></h3>
                  {out.goals.length === 0 ? <p className="text-sm text-muted">{msg("planning.monteCarloClient.aucun_objectif_defini_projeter")}</p> : (
                    <ul className="space-y-3">
                      {out.goals.map((g, gi) => (
                        <li key={g.name} className="cursor-pointer" onClick={() => { const id = goals[gi]?.id; if (id) router.push(`/plan/objectifs?objectif=${id}`); }}>
                          <div className="flex justify-between text-sm"><span>{g.name} <span className="text-muted text-xs"><span className="money">{eur0(g.target)}</span> en {NOW_Y + g.yearOffset}</span></span><span className="font-semibold tabular-nums">{Math.round(g.probability * 100)} %</span></div>
                          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mt-1" aria-hidden="true"><div className="h-full bg-ink" style={{ width: `${g.probability * 100}%` }} /></div>
                        </li>
                      ))}
                    </ul>
                  )}
                  {out.depletionProbability > 0 && <p className="text-xs text-warning mt-3">Dans {Math.round(out.depletionProbability * 100)} % des simulations, le patrimoine tombe à zéro à un moment.</p>}
                </div>
                <div className="card p-5 text-xs text-muted space-y-1.5">
                  <h3 className="text-sm font-semibold text-ink mb-2">{msg("planning.monteCarloClient.hypotheses_utilisees")}</h3>
                  <p>{msg("planning.monteCarloClient.depart")}<span className="money">{eur0(toInput(p).input.startValue)}</span>{msg("planning.monteCarloClient.epargne")}<span className="money">{eur0(p.monthlySavings)}</span>/mois{p.savingsGrowthPct ? ` (+${formatPctSmart(p.savingsGrowthPct, 2)}/an)` : ""} · horizon {p.years} ans</p>
                  <p>{KEYS.filter((k) => p.allocation[k] > 0).map((k) => `${ASSET_LABEL[k]} ${formatPctSmart(p.allocation[k], 1)} (${formatPctSmart(A.assets[k].expectedReturnPct, 2)} ± ${formatPctSmart(A.assets[k].volatilityPct, 2)})`).join(" · ")}</p>
                  <p>Inflation {formatPctSmart(A.inflationPct, 2)} · frais {formatPctSmart(p.annualCostPct, 2)}/an · rééquilibrage mensuel · {formatNumber(out.runs)} simulations{p.fixedSeed ? ` · graine ${p.seed}` : ""}</p>
                  {!!p.planMonthlyOwn && !!p.planMatchingPct && <p>Plan d'entreprise : <span className="money">{eur0(p.planMonthlyOwn)}</span>/mois de votre épargne via le plan + matching {formatPctSmart(p.planMatchingPct, 2)} (apport de l'employeur, <span className="money">{eur0(out.employerContributionsTotal)}</span>{msg("planning.monteCarloClient.sur_la_duree_hors")}</p>}
                  {p.events.length > 0 && <p className="money">Événements : {p.events.map((e) => `${e.label} ${e.amount > 0 ? "+" : ""}${eur0(e.amount)} dans ${e.yearOffset} ans`).join(" ; ")}</p>}
                  {notes.map((n) => <p key={n} className={/€/.test(n) ? "money" : undefined}>{n}</p>)}
                  <p className="pt-2 border-t border-line">{msg("planning.monteCarloClient.simulation_fondee_sur_des")}</p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* -------- Scénarios -------- */}
      <section aria-labelledby="h-sc">
        <h2 id="h-sc" className="text-base font-semibold mb-3">{msg("planning.monteCarloClient.scenarios")}</h2>
        <div className="card p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            <input aria-label={msg("planning.monteCarloClient.nom_du_scenario")} className={`${fieldBase} px-3 py-1.5 flex-1 min-w-[180px]`} placeholder={msg("planning.monteCarloClient.nom_ex_prudent_achat")} value={name} onChange={(e) => setName(e.target.value)} />
            <Button variant="secondary" onClick={saveScenario} disabled={!name.trim()}>{msg("planning.monteCarloClient.enregistrer_les_hypotheses_actuelles")}</Button>
          </div>
          {saved.length > 0 && (
            <ul className="divide-y divide-line text-sm">
              {saved.map((sc) => (
                <li key={sc.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <label className="flex items-center gap-2"><input type="checkbox" className="w-4 h-4 accent-[var(--accent)]" checked={compare.includes(sc.id)} onChange={(e) => setCompare(e.target.checked ? [...compare, sc.id].slice(-3) : compare.filter((x) => x !== sc.id))} />{sc.name}</label>
                  <span className="flex gap-1">
                    <Button variant="ghost" onClick={() => { setP(sc.params); simulate(sc.params); }}>{msg("planning.monteCarloClient.charger")}</Button>
                    <Button variant="ghost" onClick={() => removeScenario(sc.id)}>{msg("planning.debtsClient.supprimer")}</Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Button variant="primary" disabled={compare.length < 2 || busy} onClick={runCompare}>Comparer {compare.length >= 2 ? `(${compare.length})` : "2 à 3 scénarios"}</Button>
          {cmp && (
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-sm min-w-[480px]">
                <thead><tr className="text-xs text-muted"><th className="text-left font-normal py-2">{msg("planning.monteCarloClient.en_euros_d_aujourd")}</th>{cmp.map((c) => <th key={c.name} className="text-right font-normal py-2">{c.name}</th>)}</tr></thead>
                <tbody className="tabular-nums">
                  {[["Épargne / mois", (c: any) => eur0(c.params.monthlySavings)], ["Horizon", (c: any) => `${c.params.years} ans`],
                    ["Actions / Oblig. / Liq. / Immo.", (c: any) => KEYS.map((k) => c.params.allocation[k]).join(" / ")],
                    ["P10 à l'horizon", (c: any) => eur0(c.out.real.p10[c.params.years])], ["Médiane à l'horizon", (c: any) => eur0(c.out.real.p50[c.params.years])], ["P90 à l'horizon", (c: any) => eur0(c.out.real.p90[c.params.years])],
                    ...cmp[0].out.goals.map((g, gi) => [`Objectif « ${g.name} »`, (c: any) => `${Math.round((c.out.goals[gi]?.probability ?? 0) * 100)} %`] as const),
                  ].map(([l, f]) => (
                    <tr key={l as string} className="border-t border-line"><td className="py-2 text-muted">{l as string}</td>{cmp.map((c) => <td key={c.name} className="py-2 text-right">{((v: string) => /€/.test(v) ? <span className="money">{v}</span> : v)((f as any)(c))}</td>)}</tr>
                  ))}
                </tbody>
              </table>
              <Note>{msg("planning.monteCarloClient.scenarios_recalcules_avec_leur")}</Note>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
