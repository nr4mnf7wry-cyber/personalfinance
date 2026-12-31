"use client";
// Saisie du mois : état et chargement (catégories, montants, soldes), enregistrement automatique et
// actions sur les catégories. L'affichage est découpé dans components/budget/input/*.
import { useEffect, useMemo, useRef, useState } from "react";
import BalancesSection from "@/components/budget/input/BalancesSection";
import type { RowContext } from "@/components/budget/input/CategoryRow";
import GroupSection, { CondensedTotals, RevenueSections } from "@/components/budget/input/GroupSection";
import MonthHeader from "@/components/budget/input/MonthHeader";
import MonthlyCheckPanel from "@/components/budget/input/MonthlyCheckPanel";
import MonthSummary from "@/components/budget/input/MonthSummary";
import { dueOfMonth, prefillMonth, revenusOf } from "@/components/budget/input/prefill";
import { DETAILED_GROUPS, type Category, type GoalOption, type ProjectLink } from "@/components/budget/input/shared";
import { useCategoryActions } from "@/components/budget/input/useCategoryActions";
import { useInvestedThisMonth } from "@/components/budget/input/useInvestedThisMonth";
import { useMonthAutosave } from "@/components/budget/input/useMonthAutosave";
import { useRevenueOwners } from "@/components/couple/revenue";
import { useConfirm } from "@/components/ui/Dialog";
import { ErrorState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { getJson, sendJson } from "@/lib/api";
import { Group, MONTH_LABELS } from "@/lib/budget/categories";
import { adjustmentOf, monthCheck, saveOutcome, type MonthFlows } from "@/lib/budget/monthInput";
import type { FixedCost } from "@/lib/calendar/fixedCosts";
import { useCouple } from "@/lib/couple/client";
import { TAX_PARAMS_UNAVAILABLE } from "@/lib/hooks/useInvestmentData";
import { usePeriod } from "@/lib/hooks/usePeriod";
import { useSalaryLedger } from "@/lib/hooks/useSalaryLedger";
import { msg } from "@/lib/i18n/budget";
import type { TaxParam } from "@/lib/tax/params";

/** État enregistré d'une ligne (montant, tags, projet), comparable à ce qui est affiché. */
const lineState = (l: { amount?: number | null; tags?: string[]; projectId?: string | null; projectLineId?: string | null }) => JSON.stringify([l.amount == null ? null : Math.round(l.amount * 100) / 100, l.tags ?? [], l.projectId ?? null, l.projectLineId ?? null]);
const EMPTY_LINE = lineState({});
const balanceState = (start?: number | null, end?: number | null) => JSON.stringify([start ?? null, end ?? null]);

export default function InputClient() {
  const toast = useToast();
  const confirmDialog = useConfirm();
  // Période partagée avec les autres pages (et visible dans l'adresse)
  const { year, month, setPeriod } = usePeriod();
  const [detailed, setDetailed] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [catsLoaded, setCatsLoaded] = useState(false); // évite d'afficher « aucune catégorie » avant la réponse
  // undefined = aucune valeur saisie (différent de 0 €)
  const [amounts, setAmounts] = useState<Record<string, number | undefined>>({});
  const [tags, setTags] = useState<Record<string, string[]>>({});
  // Projet lié par ligne (tag « Projet ») : { projectId, lineId }
  const [projects, setProjects] = useState<Record<string, ProjectLink | null>>({});
  const [goalList, setGoalList] = useState<GoalOption[]>([]);
  const salary = useSalaryLedger(year);
  const [taxParams, setTaxParams] = useState<TaxParam[]>([]);
  const [taxParamsError, setTaxParamsError] = useState<string | null>(null);
  const [startBalance, setStartBalance] = useState<number | "">("");
  const [endBalance, setEndBalance] = useState<number | "">("");
  // Lecture du mois en échec : message + « Réessayer », et AUCUN enregistrement automatique (ready reste false)
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [ready, setReady] = useState(false); // true une fois le préremplissage du mois terminé (évite un auto-save prématuré)
  const [newCatName, setNewCatName] = useState<Record<Group, string>>({ revenus: "", fixes: "", variables: "", epargne: "" });
  const [newCatExpiry, setNewCatExpiry] = useState<Record<Group, string>>({ revenus: "", fixes: "", variables: "", epargne: "" });
  const [stoppingCategoryId, setStoppingCategoryId] = useState<string | null>(null);
  const [stopMonthValue, setStopMonthValue] = useState("");
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [prevMonthRevenus, setPrevMonthRevenus] = useState(0);
  const { me } = useCouple(); const owners = useRevenueOwners(categories);
  // Ce que la base contient déjà pour ce mois : seules les lignes modifiées ici partent à l'enregistrement, pour ne pas
  // écraser ce que l'autre membre (ou un autre appareil) vient de changer.
  const known = useRef<{ lines: Map<string, string>; balances: string; /** charges fixes reportées du mois précédent */ carried: Map<string, string> }>({ lines: new Map(), balances: "", carried: new Map() });
  function refetchCategories() {
    getJson("/api/categories").then((c) => { setCategories(c); setLoadError(null); setCatsLoaded(true); })
      .catch((e: Error) => setLoadError(`Lecture des catégories impossible : ${e.message}`));
    getJson("/api/goals", []).then(setGoalList).catch(() => {});
    // Lecture en échec : « paramètres fiscaux indisponibles », distinct d'un paramètre absent pour l'année
    getJson("/api/tax-parameters").then((p) => { setTaxParams(p); setTaxParamsError(null); }).catch(() => setTaxParamsError(TAX_PARAMS_UNAVAILABLE));
  }

  useEffect(() => {
    refetchCategories();
  }, []);

  const activeCategories = useMemo(() => {
    const cutoff = new Date(year, month - 1, 1);
    return categories.filter((c) => !(c as any).archived && c.group !== "epargne" && (!c.expiresAt || new Date(c.expiresAt) >= cutoff));
  }, [categories, year, month]);

  const adjustmentCategory = activeCategories.find((c) => c.isAdjustment) ?? null;

  // Préremplissage : relancé au changement de mois ou du NOMBRE de catégories (pas à chaque modification d'une
  // catégorie, qui effacerait la saisie en cours) ; la liste lue est celle du rendu qui a lancé l'effet.
  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;
  useEffect(() => {
    if (!catsLoaded) return; // sans catégorie (compte neuf) : les soldes se saisissent et s'enregistrent déjà
    const cats = categoriesRef.current;
    let cancelled = false; // ignore les réponses obsolètes si l'utilisateur change de mois entre-temps
    setReady(false);
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;

    Promise.all([
      getJson(`/api/entries?year=${year}&month=${month}`),
      getJson(`/api/entries?year=${prevYear}&month=${prevMonth}`),
      getJson(`/api/balances?year=${year}&month=${month}`),
      getJson(`/api/balances?year=${prevYear}&month=${prevMonth}`),
      getJson<FixedCost[]>("/api/fixed-costs", []),
    ]).then(([currentData, prevData, balanceData, prevBalanceData, fixedCosts]: [any[], any[], any[], any[], FixedCost[]]) => {
      if (cancelled) return;
      const { map, tagMap, projMap } = prefillMonth(cats, currentData, prevData, dueOfMonth(fixedCosts, { year: prevYear, month: prevMonth }, { year, month }));
      setAmounts(map);
      setTags(tagMap);
      setProjects(projMap);

      // Revenus du mois précédent, pour le contrôle mensuel plus bas
      setPrevMonthRevenus(revenusOf(prevData));

      known.current = { carried: new Map(cats.filter((c) => c.group === "fixes" && map[c.id] != null && !currentData.some((e) => e.category === c.name && e.group === c.group && !e.subCategory)).map((c) => [`${c.group}|${c.name}`, lineState({ amount: map[c.id] })])),
        lines: new Map((currentData as any[]).filter((e) => !e.subCategory).map((e) => [`${e.group}|${e.category}`, lineState(e)])), balances: balanceState(balanceData[0]?.startBalance ?? prevBalanceData[0]?.endBalance, balanceData[0]?.endBalance) };
      const b = balanceData[0];
      const prevB = prevBalanceData[0];
      // le solde de fin du mois précédent devient le solde de début de ce mois-ci,
      // sauf si ce mois a déjà son propre solde de début explicitement saisi
      setStartBalance(b?.startBalance ?? prevB?.endBalance ?? "");
      setEndBalance(b?.endBalance ?? "");
      // laisse React appliquer les nouveaux states avant d'activer l'auto-save,
      // pour ne pas déclencher une sauvegarde sur les anciennes valeurs
      setLoadError(null);
      setTimeout(() => { if (!cancelled) setReady(true); }, 0);
    }).catch((e: Error) => { if (!cancelled) setLoadError(`Lecture du mois impossible : ${e.message}. Rien n'a été modifié.`); });
    return () => { cancelled = true; };
  }, [year, month, catsLoaded, categories.length, reloadKey]);

  // Montant net investi du mois (components/budget/input/useInvestedThisMonth.ts) ;
  // null = investi du mois inconnu (lecture en cours ou en échec) : pas d'ajustement ni de contrôle calculés sans lui
  const { investedThisMonth, investError, investedDetail } = useInvestedThisMonth(year, month, reloadKey);

  const rawTotals = useMemo(() => {
    const t: Record<Group, number> = { revenus: 0, fixes: 0, variables: 0, epargne: 0 };
    for (const c of activeCategories) {
      if (c.isAdjustment) continue;
      t[c.group] += amounts[c.id] ?? 0;
    }
    return t;
  }, [activeCategories, amounts]);

  // Même équation pour l'ajustement et le contrôle du mois (lib/budget/monthInput.ts)
  const flows: MonthFlows = useMemo(() => ({
    startBalance: startBalance === "" ? null : Number(startBalance), endBalance: endBalance === "" ? null : Number(endBalance),
    revenueBase: prevMonthRevenus, fixes: rawTotals.fixes, variables: rawTotals.variables, invested: investedThisMonth,
  }), [startBalance, endBalance, prevMonthRevenus, rawTotals, investedThisMonth]);
  // null = pas d'ajustement (solde manquant ou investi inconnu) : aucune ligne enregistrée, « — » à l'écran
  const adjustmentAmount = useMemo(() => (adjustmentCategory ? adjustmentOf(flows) : null), [adjustmentCategory, flows]);

  const totals = useMemo(() => {
    const t = { ...rawTotals };
    if (adjustmentCategory && adjustmentAmount != null) t[adjustmentCategory.group] += adjustmentAmount;
    return t;
  }, [rawTotals, adjustmentCategory, adjustmentAmount]);

  // Affichage : un groupe où rien n'est renseigné est inconnu (« — »), pas à 0 €
  const shownTotals = useMemo(() => Object.fromEntries(Object.entries(totals).map(([g, v]) => [g, activeCategories.some((c) => c.group === g && (c.isAdjustment ? adjustmentAmount != null : amounts[c.id] !== undefined)) ? v : null])) as Record<Group, number | null>, [totals, activeCategories, amounts, adjustmentAmount]);

  async function saveNow() {
    // Investi du mois encore inconnu : la ligne d'ajustement n'est pas envoyée (laissée telle quelle), jamais recalculée sans lui
    const lines: any[] = activeCategories.filter((c) => !(c.isAdjustment && investedThisMonth === null)).map((c) => ({
      group: c.group,
      category: c.name,
      subCategory: null,
      amount: c.isAdjustment ? adjustmentAmount : amounts[c.id] === undefined ? null : Math.round((amounts[c.id] as number) * 100) / 100,
      tags: tags[c.id] ?? [],
      projectId: projects[c.id]?.projectId ?? null, projectLineId: projects[c.id]?.lineId ?? null,
    }));

    const start = startBalance === "" ? null : Number(startBalance), end = endBalance === "" ? null : Number(endBalance);
    const base = known.current; const keyOf = (l: any) => `${l.group}|${l.category}`;
    const changed = lines.filter((l) => (base.lines.get(keyOf(l)) ?? EMPTY_LINE) !== lineState(l)); const balances = balanceState(start, end);
    const same = () => Promise.resolve(new Response(null, { status: 204 })); // rien à enregistrer
    const [entriesRes, balancesRes] = await Promise.all([
      changed.length ? sendJson("/api/entries", "POST", { year, month, lines: changed.map((l) => (base.carried.get(keyOf(l)) === lineState(l) ? { ...l, carried: true } : l)) }).catch(() => null) : same(),
      balances !== base.balances ? sendJson("/api/balances", "POST", { year, month, startBalance: start, endBalance: end }).catch(() => null) : same(),
    ]);
    if (known.current === base) { if (entriesRes?.ok) for (const l of changed) base.lines.set(keyOf(l), lineState(l)); if (balancesRes?.ok) base.balances = balances; }
    // Les DEUX réponses comptent : « enregistré » seulement si montants ET soldes le sont
    return saveOutcome(entriesRes, balancesRes);
  }

  // Auto-sauvegarde : dès qu'un montant ou un solde change,
  // on enregistre automatiquement après une courte pause (pas de bouton à cliquer)
  const { saveStatus, saveError } = useMonthAutosave(saveNow, [amounts, tags, projects, startBalance, endBalance, adjustmentAmount], ready, loadError);

  const { handleAddCategory, handleRenameCategory, handleDeleteCategory, handleStopCategory, handleToggleFlag, handleSetParentGroup, handleSwitchFixedVariable } =
    useCategoryActions({ confirmDialog, refetchCategories, newCatName, setNewCatName, newCatExpiry, setNewCatExpiry, setAmounts, setStoppingCategoryId, setMenuOpenId, report: (e) => { if (e) toast(e, "error"); } });

  // ---- Contrôle mensuel : même équation que l'ajustement (lib/budget/monthInput.ts) ----
  const depensesThisMonth = totals.fixes + totals.variables;
  const hasBalances = startBalance !== "" && endBalance !== "";
  const check = monthCheck(flows, adjustmentAmount); // null tant qu'un solde ou l'investi du mois manque
  const subtotal = check?.beforeInvest ?? 0;
  const expectedEndBalance = check?.expectedEnd ?? 0;
  const ecart = check?.gap ?? 0;
  const controlOk = check != null && Math.abs(ecart) < 1;
  const prevMonthLabel = MONTH_LABELS[(month === 1 ? 12 : month - 1) - 1];

  // ---- Complétude : une catégorie est « renseignée » dès qu'une valeur (même 0 €) est saisie ----
  const fillable = activeCategories.filter((c) => !c.isAdjustment && DETAILED_GROUPS.includes(c.group));
  const filled = fillable.filter((c) => amounts[c.id] !== undefined).length;
  const completion = fillable.length ? filled / fillable.length : 0;

  const row: RowContext = {
    year, month, amounts, setAmounts, tags, setTags, projects, setProjects, goalList, adjustmentAmount,
    menuOpenId, setMenuOpenId, stoppingCategoryId, setStoppingCategoryId, stopMonthValue, setStopMonthValue,
    owners, me, salary, taxParams, taxParamsError,
    handleRenameCategory, handleSwitchFixedVariable, handleToggleFlag, handleSetParentGroup, handleStopCategory, handleDeleteCategory,
  };

  return (
    <div>
      <MonthHeader year={year} month={month} setPeriod={setPeriod} detailed={detailed} setDetailed={setDetailed} refetchCategories={refetchCategories} />

      <div className="grid lg:grid-cols-[minmax(0,760px)_1fr] gap-8 items-start">
        {/* ---------- Formulaire ---------- */}
        <div className="space-y-8 min-w-0">
          {loadError && <ErrorState message={loadError} onRetry={() => { setLoadError(null); if (!catsLoaded) refetchCategories(); else setReloadKey((k) => k + 1); }} />}
          {salary.loadError && (
            <p role="alert" className="text-small text-warning">{salary.loadError} <button type="button" className="underline underline-offset-2" onClick={salary.reload}>Réessayer</button></p>
          )}
          <BalancesSection startBalance={startBalance} setStartBalance={setStartBalance} endBalance={endBalance} setEndBalance={setEndBalance}
            adjustmentCategory={adjustmentCategory} adjustmentAmount={adjustmentAmount} investError={investError} investedThisMonth={investedThisMonth} />

          {!catsLoaded && !loadError && <div className="card h-[420px] animate-pulse" aria-busy="true" aria-label="Chargement des catégories" />}
          {!catsLoaded ? null : !detailed ? (
            <CondensedTotals totals={shownTotals} />
          ) : (
            DETAILED_GROUPS.map((g) => g === "revenus" && owners ? (
              <RevenueSections key={g} cats={activeCategories.filter((c) => c.group === g)} owners={owners} total={shownTotals[g]} row={row} onAdd={handleAddCategory} />
            ) : (
              <GroupSection key={g} g={g} cats={activeCategories.filter((c) => c.group === g)} total={shownTotals[g]} row={row}
                newCatName={newCatName} setNewCatName={setNewCatName} newCatExpiry={newCatExpiry} setNewCatExpiry={setNewCatExpiry} handleAddCategory={handleAddCategory} />
            ))
          )}

          <MonthlyCheckPanel check={check} hasBalances={hasBalances} investError={investError} controlOk={controlOk} startBalance={startBalance} endBalance={endBalance}
            prevMonthLabel={prevMonthLabel} prevMonthRevenus={prevMonthRevenus} depensesThisMonth={depensesThisMonth} subtotal={subtotal} expectedEndBalance={expectedEndBalance} ecart={ecart} investedDetail={investedDetail} />
        </div>

        <MonthSummary saveStatus={saveStatus} saveError={saveError} loadError={loadError} filled={filled} fillableCount={fillable.length} completion={completion}
          totals={shownTotals} depensesThisMonth={depensesThisMonth} hasCheck={check != null} controlOk={controlOk} ecart={ecart} />
      </div>
    </div>
  );
}
