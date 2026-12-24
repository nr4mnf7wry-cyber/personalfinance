"use client";
import { Fragment, useEffect, useMemo, useState } from "react";
import ExcelImport from "@/components/budget/ExcelImport";
import { Note } from "@/components/help/Help";
import SalaryInline from "@/components/tax/SalaryInline";
import Amount from "@/components/ui/Amount";
import Button, { buttonClass } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { fieldBase } from "@/components/ui/Field";
import MonthYearPicker from "@/components/ui/MonthYearPicker";
import PageHeader from "@/components/ui/PageHeader";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { getJson, sendJson } from "@/lib/api";
import { GROUP_LABELS, Group, MONTH_LABELS } from "@/lib/budget/categories";
import { adjustmentOf, monthCheck, saveOutcome, type MonthFlows } from "@/lib/budget/monthInput";
import { investmentCashFlowEur } from "@/lib/finance/aggregate";
import { formatDate, num } from "@/lib/format";
import { loadRate, toRates, rateOf } from "@/lib/fx/rates";
import { TAX_PARAMS_UNAVAILABLE } from "@/lib/hooks/useInvestmentData";
import { usePeriod } from "@/lib/hooks/usePeriod";
import { useSalaryLedger } from "@/lib/hooks/useSalaryLedger";
import { msg } from "@/lib/i18n/budget";
import type { TaxParam } from "@/lib/tax/params";
import { salaryPersonOf } from "@/lib/tax/salary";

type Category = {
  id: string;
  group: Group;
  name: string;
  expiresAt: string | null;
  isInvestment: boolean;
  isAdjustment: boolean;
  parentGroup: string | null;
  order: number;
  defaultAmount: number | null;
};

const now = new Date();
// « Épargne » n'est plus saisie : elle est calculée à partir des soldes et des investissements (archives conservées)
const GROUPS: Group[] = ["revenus", "fixes", "variables"];
// Épargne n'est plus affichée comme catégorie à saisir manuellement : elle est
// désormais calculée automatiquement (solde fin - solde début, voir plus haut sur la
// page). Le suivi des investissements se fait directement sur /investments.
const DETAILED_GROUPS: Group[] = ["revenus", "fixes", "variables"];

export default function InputClient() {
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
  const [projects, setProjects] = useState<Record<string, { projectId: string; lineId: string | null } | null>>({});
  const [goalList, setGoalList] = useState<{ id: string; name: string; type: string; status: string; archived: boolean; lines: { id: string; name: string }[] }[]>([]);
  const salary = useSalaryLedger(year);
  const [taxParams, setTaxParams] = useState<TaxParam[]>([]);
  const [taxParamsError, setTaxParamsError] = useState<string | null>(null);
  const [startBalance, setStartBalance] = useState<number | "">("");
  const [endBalance, setEndBalance] = useState<number | "">("");
  const [investTicker, setInvestTicker] = useState("");
  const [investQty, setInvestQty] = useState<number | "">("");
  const [investPrice, setInvestPrice] = useState<number | "">("");
  const [investCurrency, setInvestCurrency] = useState("EUR");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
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
  // null = investi du mois inconnu (lecture en cours ou en échec) : pas d'ajustement ni de contrôle calculés sans lui
  const [investedThisMonth, setInvestedThisMonth] = useState<number | null>(null);
  const [investError, setInvestError] = useState<string | null>(null);
  const [investedDetail, setInvestedDetail] = useState<{ label: string; amount: number }[]>([]);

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
  const investmentCategory = activeCategories.find((c) => c.isInvestment) ?? null;

  useEffect(() => {
    if (categories.length === 0) return;
    let cancelled = false; // ignore les réponses obsolètes si l'utilisateur change de mois entre-temps
    setReady(false);
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;

    Promise.all([
      getJson(`/api/entries?year=${year}&month=${month}`),
      getJson(`/api/entries?year=${prevYear}&month=${prevMonth}`),
      getJson(`/api/balances?year=${year}&month=${month}`),
      getJson(`/api/balances?year=${prevYear}&month=${prevMonth}`),
    ]).then(([currentData, prevData, balanceData, prevBalanceData]: [any[], any[], any[], any[]]) => {
      if (cancelled) return;
      const map: Record<string, number | undefined> = {};
      const tagMap: Record<string, string[]> = {};
      const projMap: Record<string, { projectId: string; lineId: string | null } | null> = {};
      for (const c of categories) {
        const own = currentData.find((e) => e.category === c.name && e.group === c.group && !e.subCategory);
        if (own) {
          // le mois sélectionné a déjà été saisi -> on affiche SES propres valeurs
          map[c.id] = own.amount;
          tagMap[c.id] = own.tags ?? [];
          projMap[c.id] = own.projectId ? { projectId: own.projectId, lineId: own.projectLineId ?? null } : null;
        } else if (c.group === "fixes") {
          // nouveau mois : seules les dépenses fixes se pré-remplissent (elles ne changent pas).
          // S'il n'y a encore aucun historique (ex: dette tout juste créée), on part du
          // montant par défaut connu (ex: la mensualité) plutôt que de 0.
          const prev = prevData.find((e) => e.category === c.name && e.group === c.group && !e.subCategory);
          map[c.id] = prev?.amount ?? c.defaultAmount ?? undefined;
          tagMap[c.id] = []; // les tags ne se reportent jamais d'un mois à l'autre
        } else {
          // revenus / variables : vierges sur un nouveau mois (pas « 0 € » : rien de saisi)
          map[c.id] = undefined;
          tagMap[c.id] = [];
        }
      }
      setAmounts(map);
      setTags(tagMap);
      setProjects(projMap);

      // Revenus du mois précédent, pour le contrôle mensuel plus bas
      setPrevMonthRevenus(prevData.filter((e: any) => e.group === "revenus").reduce((s: number, e: any) => s + e.amount, 0));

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
  }, [year, month, categories.length, reloadKey]);

  // Montant net investi (bourse + non coté) ce mois-ci, pour le contrôle mensuel —
  // l'argent investi sort du compte sans être une "dépense" au sens propre.
  useEffect(() => {
    let cancelled = false;
    setInvestedThisMonth(null); setInvestedDetail([]); setInvestError(null);
    Promise.all([
      getJson("/api/investments"),
      getJson("/api/private-investments"),
    ]).then(([transactions, privateInvestments]: [any[], any[]]) => {
      const currencies = Array.from(new Set([
        ...transactions.map((t) => t.currency),
        ...privateInvestments.map((p) => p.currency),
      ].filter((c) => c && c !== "EUR")));

      Promise.all(currencies.map((c) => loadRate(c)))
        .then((rateInfos) => {
          if (cancelled) return;
          const rates = toRates(rateInfos);

          const listedTx = transactions.filter((t) => { const d = new Date(t.date); return d.getFullYear() === year && d.getMonth() + 1 === month; });
          // sortie réelle du compte, au taux BCE du jour de l'opération quand il est enregistré (lib/finance/aggregate, même calcul que l'épargne)
          const cash = (t: any) => investmentCashFlowEur(t, rates);
          const listed = listedTx.reduce((s, t) => s + cash(t), 0);

          // Création d'un nouvel investissement non coté = argent qui sort du compte (+)
          const newPI = privateInvestments.filter((p) => { const d = new Date(p.startDate); return d.getFullYear() === year && d.getMonth() + 1 === month; });
          const nonListedNew = newPI.reduce((s, p) => s + p.amountInvested * rateOf(rates, p.currency), 0);

          // Clôture d'un investissement non coté = argent qui REVIENT sur le compte (-),
          // symétrique à une vente d'action
          const closedPI = privateInvestments.filter((p) => p.closedAt && (() => { const d = new Date(p.closedAt); return d.getFullYear() === year && d.getMonth() + 1 === month; })());
          const nonListedClosed = closedPI.reduce((s, p) => s - (p.closedAmount ?? 0) * rateOf(rates, p.currency), 0);

          setInvestedDetail([
            ...listedTx.map((t) => ({
              label: `${t.type === "vente" ? "Vente" : "Achat"} ${t.ticker} (${formatDate(t.date)})`,
              amount: cash(t),
            })),
            ...newPI.map((p) => ({ label: `Nouvel investissement "${p.name}" (${formatDate(p.startDate)})`, amount: p.amountInvested * rateOf(rates, p.currency) })),
            ...closedPI.map((p) => ({ label: `Clôture "${p.name}" (${formatDate(p.closedAt)})`, amount: -(p.closedAmount ?? 0) * rateOf(rates, p.currency) })),
          ]);
          // devise sans taux : montant investi inconnu, jamais compté pour 0 (le contrôle et l'ajustement sont suspendus)
          const missingRate = [...listedTx.filter((t) => t.currency && t.currency !== "EUR" && !(t.fxRateToEur > 0)).map((t) => t.currency),
            ...newPI.map((p) => p.currency), ...closedPI.map((p) => p.currency)].some((c) => c && c !== "EUR" && rateOf(rates, c) === 0);
          if (missingRate) { setInvestedThisMonth(null); setInvestError("Montant investi du mois inconnu : taux de change indisponible."); return; }
          setInvestedThisMonth(listed + nonListedNew + nonListedClosed);
        });
    }).catch((e: Error) => { if (!cancelled) setInvestError(`Montant investi du mois indisponible : ${e.message}`); });
    return () => { cancelled = true; };
  }, [year, month, reloadKey]);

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

  async function saveNow() {
    // Investi du mois encore inconnu : la ligne d'ajustement n'est pas envoyée (laissée telle quelle), jamais recalculée sans lui
    const lines: any[] = activeCategories.filter((c) => !(c.isAdjustment && investedThisMonth === null)).map((c) => ({
      group: c.group,
      category: c.name,
      subCategory: null,
      amount: c.isAdjustment ? adjustmentAmount : amounts[c.id] === undefined ? null : Math.round((amounts[c.id] as number) * 100) / 100,
      tags: tags[c.id] ?? [],
      projectId: projects[c.id]?.projectId ?? null, projectLineId: projects[c.id]?.lineId ?? null,
      ...(c.isInvestment && investTicker && investQty && investPrice
        ? { investment: { ticker: investTicker, quantity: Number(investQty), unitPrice: Number(investPrice), currency: investCurrency } }
        : {}),
    }));

    const [entriesRes, balancesRes] = await Promise.all([
      sendJson("/api/entries", "POST", { year, month, lines }).catch(() => null),
      sendJson("/api/balances", "POST", {
        year, month,
        startBalance: startBalance === "" ? null : Number(startBalance),
        endBalance: endBalance === "" ? null : Number(endBalance),
      }).catch(() => null),
    ]);
    // Les DEUX réponses comptent : « enregistré » seulement si montants ET soldes le sont
    const out = await saveOutcome(entriesRes, balancesRes);
    setSaveStatus(out.ok ? "saved" : "error");
    setSaveError(out.ok ? null : out.error);
  }

  // Auto-sauvegarde : dès qu'un montant, le solde ou les infos d'investissement changent,
  // on enregistre automatiquement après une courte pause (pas de bouton à cliquer)
  useEffect(() => {
    if (!ready || loadError) return;
    setSaveStatus("saving");
    const t = setTimeout(() => { saveNow(); }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amounts, tags, projects, startBalance, endBalance, investTicker, investQty, investPrice, investCurrency, adjustmentAmount, ready, loadError]);

  async function handleAddCategory(group: Group) {
    const name = newCatName[group].trim();
    if (!name) return;
    const res = await sendJson("/api/categories", "POST", { group, name, expiresAt: newCatExpiry[group] || null });
    if (res.ok) {
      setNewCatName((s) => ({ ...s, [group]: "" }));
      setNewCatExpiry((s) => ({ ...s, [group]: "" }));
      refetchCategories();
    }
  }

  async function handleRenameCategory(cat: Category, newName: string) {
    if (!newName.trim() || newName.trim() === cat.name) return;
    await fetch(`/api/categories/${cat.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName.trim() }),
    });
    refetchCategories();
  }

  async function handleDeleteCategory(cat: Category) {
    if (!(await confirmDialog({ title: `Supprimer la catégorie « ${cat.name} » ?`, message: "Elle disparaîtra du formulaire pour tous les mois. L'historique déjà saisi est conservé.", confirmLabel: "Supprimer", danger: true }))) return;
    await sendJson(`/api/categories/${cat.id}`, "DELETE");
    setAmounts((a) => {
      const { [cat.id]: _, ...rest } = a;
      return rest;
    });
    refetchCategories();
  }

  // Arrête une catégorie à partir d'un mois donné (inclus), sans toucher aux mois
  // antérieurs : ni le formulaire pour les mois passés, ni l'historique ne sont affectés.
  async function handleStopCategory(cat: Category, stopYear: number, stopMonth: number) {
    // dernier mois encore actif = le mois juste avant celui choisi
    const lastActiveMonth = stopMonth === 1 ? 12 : stopMonth - 1;
    const lastActiveYear = stopMonth === 1 ? stopYear - 1 : stopYear;
    await fetch(`/api/categories/${cat.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expiresAt: new Date(lastActiveYear, lastActiveMonth - 1, 1).toISOString() }),
    });
    setStoppingCategoryId(null);
    refetchCategories();
  }

  async function handleToggleFlag(cat: Category, flag: "isInvestment" | "isAdjustment") {
    await sendJson(`/api/categories/${cat.id}`, "PATCH", { [flag]: !cat[flag] });
    refetchCategories();
  }

  async function handleSetParentGroup(cat: Category, value: string) {
    await sendJson(`/api/categories/${cat.id}`, "PATCH", { parentGroup: value.trim() || null });
    refetchCategories();
  }

  // Bascule rapide entre dépense fixe et variable, directement depuis la saisie du mois
  // (jusqu'ici il fallait passer par l'historique pour changer le groupe d'une catégorie)
  async function handleSwitchFixedVariable(cat: Category) {
    const newGroup: Group = cat.group === "fixes" ? "variables" : "fixes";
    await sendJson(`/api/categories/${cat.id}`, "PATCH", { group: newGroup });
    setMenuOpenId(null);
    refetchCategories();
  }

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

  // Entrée = passer au montant suivant (saisie rapide au clavier)
  function focusNext(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const all = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-amount]"));
    const i = all.indexOf(e.currentTarget);
    (all[i + 1] ?? e.currentTarget).focus();
    all[i + 1]?.select();
  }

  const status = (
    <span className="text-sm inline-flex items-center gap-1.5" role="status" aria-live="polite">
      {saveStatus === "saving" && <span className="text-muted">{msg("budget.budgetClient.enregistrement")}</span>}
      {saveStatus === "saved" && <span className="text-positive inline-flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-positive" aria-hidden="true" />{msg("budget.inputClient.enregistre")}</span>}
      {saveStatus === "error" && !loadError && <span className="text-negative">{saveError}</span>}
      {loadError && <span className="text-warning">Lecture en échec : rien n'est enregistré</span>}
    </span>
  );

  const balanceInput = (label: string, value: number | "", set: (v: number | "") => void, hint?: string) => (
    <label className="block">
      <span className="text-xs text-muted">{label}</span>
      <span className="mt-1 flex items-baseline gap-1 border-b border-gray-300 focus-within:border-accent pb-1">
        <input
          type="number" inputMode="decimal" step="0.01" data-amount
          value={value}
          onChange={(e) => set(e.target.value === "" ? "" : Number(e.target.value))}
          onKeyDown={focusNext}
          placeholder="—"
          className="no-spinner text-xl font-semibold w-full bg-transparent border-none p-0 focus:outline-none tabular-nums placeholder:text-gray-400 placeholder:font-normal"
        />
        <span className="text-sm text-muted">€</span>
      </span>
      {hint && <span className="text-xs text-muted mt-1 block">{hint}</span>}
    </label>
  );

  return (
    <div>
      <PageHeader title={msg("budget.nav.saisie_du_mois")} subtitle={`${MONTH_LABELS[month - 1]} ${year}`}>
        <MonthYearPicker year={year} month={month} onChange={setPeriod} />
        <div role="radiogroup" aria-label={msg("budget.inputClient.mode_d_affichage")} className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-surface text-sm">
          {[false, true].map((d) => (
            <button key={String(d)} role="radio" aria-checked={detailed === d} onClick={() => setDetailed(d)}
              className={`px-3 py-1.5 rounded-md ${detailed === d ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}>
              {d ? "Détaillé" : "Condensé"}
            </button>
          ))}
        </div>
        <details className="relative">
          <summary className={buttonClass("ghost", "sm", "list-none cursor-pointer")} aria-label={msg("budget.pageHeader.autres_actions")}>⋯</summary>
          <div className="absolute right-0 mt-1 z-20 card bg-surface shadow-elev-2 p-2 w-64">
            <ExcelImport onImported={() => refetchCategories()} />
            <Note>{msg("budget.inputClient.cree_les_categories_et")}</Note>
          </div>
        </details>
      </PageHeader>

      <div className="grid lg:grid-cols-[minmax(0,760px)_1fr] gap-8 items-start">
        {/* ---------- Formulaire ---------- */}
        <div className="space-y-8 min-w-0">
          {loadError && <ErrorState message={loadError} onRetry={() => { setLoadError(null); if (!catsLoaded) refetchCategories(); else setReloadKey((k) => k + 1); }} />}
          {salary.loadError && (
            <p role="alert" className="text-small text-warning">{salary.loadError} <button type="button" className="underline underline-offset-2" onClick={salary.reload}>Réessayer</button></p>
          )}
          <section aria-label={msg("budget.inputClient.soldes_du_compte")} className="card p-5 grid grid-cols-2 gap-6">
            {balanceInput("Solde en début de mois", startBalance, setStartBalance, "Repris du solde de fin du mois précédent")}
            {balanceInput("Solde en fin de mois", endBalance, setEndBalance, "Nécessaire pour calculer l'épargne")}
            {adjustmentCategory && (
              <p className="col-span-2 text-xs text-muted">
                « {adjustmentCategory.name} » est calculé automatiquement : <span className="tabular-nums text-ink">{adjustmentAmount == null ? "—" : <Amount value={adjustmentAmount} />}</span>
                {adjustmentAmount == null && (investError ?? (investedThisMonth === null ? " (montant investi du mois en cours de lecture)" : " (renseignez les deux soldes)"))}
              </p>
            )}
          </section>

          {!catsLoaded && !loadError && <div className="card h-[420px] animate-pulse" aria-busy="true" aria-label="Chargement des catégories" />}
          {catsLoaded && categories.length === 0 && (
            <EmptyState title={msg("budget.inputClient.aucune_categorie_pour_l")} hint={msg("budget.inputClient.ajoutez_vos_revenus_et")} />
          )}

          {!catsLoaded ? null : !detailed ? (
            <section className="card divide-y divide-line" aria-label={msg("budget.inputClient.totaux_du_mois")}>
              {DETAILED_GROUPS.map((g) => (
                <div key={g} className="flex justify-between px-5 py-3 text-sm">
                  <span className="text-muted">{GROUP_LABELS[g]}</span>
                  <span className="tabular-nums font-medium"><Amount value={totals[g]} /></span>
                </div>
              ))}
            </section>
          ) : (
            DETAILED_GROUPS.map((g) => {
              const cats = activeCategories.filter((c) => c.group === g);
              return (
                <section key={g} aria-labelledby={`grp-${g}`}>
                  <div className="flex items-baseline justify-between mb-2 px-1">
                    <h2 id={`grp-${g}`} className="text-sm font-semibold text-ink">{GROUP_LABELS[g]}</h2>
                    <span className="text-sm text-muted tabular-nums"><Amount value={totals[g]} /></span>
                  </div>
                  <div className="card divide-y divide-line">
                    {cats.map((c) => {
                      const empty = !c.isAdjustment && amounts[c.id] === undefined;
                      return (
                        <Fragment key={c.id}><div className="relative px-4 py-2 flex items-center gap-3 hover:bg-gray-50/60">
                          <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${empty ? "bg-gray-300" : "bg-accent-strong"}`} />
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <input
                              defaultValue={c.name}
                              onBlur={(e) => handleRenameCategory(c, e.target.value)}
                              aria-label={`Nom de la catégorie ${c.name}`}
                              className="min-w-0 flex-1 text-sm text-ink bg-transparent border border-transparent hover:border-gray-200 rounded px-1 py-0.5 focus:border-gray-300 focus:outline-none truncate"
                            />
                            {c.isAdjustment && <span className="text-xs bg-cream text-accent-strong rounded px-1.5 py-0.5 shrink-0">{msg("budget.inputClient.auto")}</span>}
                            {projects[c.id] && <span className="text-xs bg-cream text-accent-strong rounded px-1.5 py-0.5 shrink-0 truncate max-w-[9rem]" title="Dépense liée à un projet">{goalList.find((x) => x.id === projects[c.id]!.projectId)?.name ?? "Projet"}</span>}
                          </div>

                          {(g === "fixes" || g === "variables") && (
                            <input
                              placeholder={msg("budget.inputClient.tags_2")}
                              aria-label={`Tags pour ${c.name}`}
                              value={(tags[c.id] ?? []).join(", ")}
                              onChange={(e) => setTags((t) => ({ ...t, [c.id]: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) }))}
                              title={msg("budget.inputClient.tags_libres_separes_par")}
                              className="hidden sm:block text-xs text-muted bg-transparent border border-transparent hover:border-gray-200 rounded px-1.5 py-1 w-24 shrink-0 focus:border-gray-300 focus:outline-none placeholder:text-gray-400"
                            />
                          )}

                          {c.isAdjustment ? (
                            <span className="w-28 text-right text-sm text-muted italic tabular-nums shrink-0">{adjustmentAmount == null ? "—" : <Amount value={adjustmentAmount} />}</span>
                          ) : (
                            <div className="relative shrink-0">
                              <input
                                type="number" inputMode="decimal" step="0.01" data-amount
                                aria-label={`Montant pour ${c.name}`}
                                value={amounts[c.id] ?? ""}
                                placeholder="—"
                                onChange={(e) => setAmounts((a) => ({ ...a, [c.id]: e.target.value === "" ? undefined : Number(e.target.value) }))}
                                onKeyDown={focusNext}
                                className={`${fieldBase} no-spinner pl-3 pr-6 py-2 w-28 text-right tabular-nums focus:border-accent focus:outline-none placeholder:text-gray-400`}
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted pointer-events-none">€</span>
                            </div>
                          )}

                          <button
                            onClick={() => setMenuOpenId(menuOpenId === c.id ? null : c.id)}
                            aria-label={`Actions pour ${c.name}`} aria-expanded={menuOpenId === c.id}
                            className="text-muted hover:text-ink hover:bg-gray-100 rounded w-8 h-8 shrink-0"
                          >
                            ⋯
                          </button>

                          {menuOpenId === c.id && (
                            <div className="absolute right-2 top-11 z-10 card bg-surface shadow-elev-2 py-1 w-72 text-sm">
                              {(g === "fixes" || g === "variables") && (
                                <>
                                  <button onClick={() => handleSwitchFixedVariable(c)} className="w-full text-left px-4 py-2 hover:bg-gray-50">
                                    Passer en dépense {g === "fixes" ? "variable" : "fixe"}
                                  </button>
                                  <button onClick={() => { handleToggleFlag(c, "isAdjustment"); setMenuOpenId(null); }} className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center justify-between">
                                    Ajustement automatique {c.isAdjustment && <span className="text-accent-strong">✓</span>}
                                  </button>
                                  <div className="px-4 py-2 border-t border-line">
                                    <label className="text-xs text-muted block mb-1" htmlFor={`proj-${c.id}`}>Projet</label>
                                    <select id={`proj-${c.id}`} value={projects[c.id] ? `${projects[c.id]!.projectId}|${projects[c.id]!.lineId ?? ""}` : ""}
                                      onChange={(e) => { const [pid, lid] = e.target.value.split("|"); setProjects((p) => ({ ...p, [c.id]: pid ? { projectId: pid, lineId: lid || null } : null })); }}
                                      className="w-full text-sm border border-gray-300 rounded px-2 py-1.5">
                                      <option value="">Aucun</option>
                                      {goalList.filter((x) => x.type === "project" && !x.archived && x.status !== "closed").map((x) => [
                                        <option key={x.id} value={`${x.id}|`}>{x.name}</option>,
                                        ...x.lines.map((l) => <option key={l.id} value={`${x.id}|${l.id}`}>{x.name} › {l.name}</option>),
                                      ])}
                                    </select>
                                  </div>
                                  <div className="px-4 py-2 border-t border-line sm:hidden">
                                    <label className="text-xs text-muted block mb-1">{msg("budget.inputClient.tags")}</label>
                                    <input value={(tags[c.id] ?? []).join(", ")}
                                      onChange={(e) => setTags((t) => ({ ...t, [c.id]: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) }))}
                                      className="w-full text-sm border border-gray-300 rounded px-2 py-1.5" placeholder={msg("budget.inputClient.vacances_cadeaux")} />
                                  </div>
                                </>
                              )}
                              <div className="px-4 py-2 border-t border-line">
                                <label className="text-xs text-muted block mb-1">{msg("budget.inputClient.regroupement_ex_voiture_pour")}</label>
                                <input defaultValue={c.parentGroup ?? ""} onBlur={(e) => handleSetParentGroup(c, e.target.value)} placeholder={msg("budget.inputClient.aucun")}
                                  className="w-full text-sm border border-gray-300 rounded px-2 py-1.5 focus:border-accent focus:outline-none" />
                              </div>
                              <button onClick={() => { setStoppingCategoryId(c.id); setStopMonthValue(`${year}-${String(month).padStart(2, "0")}`); setMenuOpenId(null); }}
                                className="w-full text-left px-4 py-2 hover:bg-gray-50 border-t border-line">
                                {msg("budget.inputClient.arreter_a_partir_d")}
                              </button>
                              <button onClick={() => { handleDeleteCategory(c); setMenuOpenId(null); }} className="w-full text-left px-4 py-2 hover:bg-negative-soft text-negative">
                                {msg("budget.inputClient.supprimer_la_categorie")}
                              </button>
                            </div>
                          )}

                          {stoppingCategoryId === c.id && (
                            <div className="absolute left-2 right-2 top-11 z-10 card bg-surface shadow-elev-2 p-3 flex flex-wrap items-center gap-3 text-sm">
                              <label htmlFor={`stop-${c.id}`} className="text-ink">{msg("budget.inputClient.ne_plus_afficher_a")}</label>
                              <input id={`stop-${c.id}`} type="month" value={stopMonthValue} onChange={(e) => setStopMonthValue(e.target.value)} className={`${fieldBase} px-2 py-1`} />
                              <Button variant="primary" onClick={() => { const [y, m] = stopMonthValue.split("-").map(Number); if (y && m) handleStopCategory(c, y, m); }}>{msg("budget.inputClient.confirmer")}</Button>
                              <Button variant="ghost" onClick={() => setStoppingCategoryId(null)}>{msg("budget.debtsClient.annuler")}</Button>
                              <span className="text-muted text-xs w-full">{msg("budget.inputClient.l_historique_des_mois")}</span>
                            </div>
                          )}
                        </div>
                        {g === "revenus" && taxParamsError && salary.ledger && salaryPersonOf(salary.ledger, c.name) != null && <p role="alert" className="px-4 pb-2 -mt-1 text-xs text-warning">{taxParamsError}</p>}
                        {g === "revenus" && salary.ledger && salaryPersonOf(salary.ledger, c.name) != null && (
                          <div className="px-4 pb-2 -mt-1"><SalaryInline ledger={salary.ledger} update={salary.update} encryption={salary.encryption} year={year} month={month}
                            person={salaryPersonOf(salary.ledger, c.name)!} net={amounts[c.id] ?? null} params={taxParams} label={c.name} /></div>
                        )}
                        </Fragment>
                      );
                    })}

                    {/* Ajout d'une catégorie */}
                    <div className="px-4 py-2.5 flex flex-wrap items-center gap-2">
                      <span className="text-muted" aria-hidden="true">+</span>
                      <input
                        placeholder={`Ajouter une ligne aux ${GROUP_LABELS[g].toLowerCase()}…`}
                        aria-label={`Ajouter une catégorie aux ${GROUP_LABELS[g].toLowerCase()}`}
                        value={newCatName[g]}
                        onChange={(e) => setNewCatName((x) => ({ ...x, [g]: e.target.value }))}
                        onKeyDown={(e) => e.key === "Enter" && handleAddCategory(g)}
                        className="flex-1 min-w-[160px] text-sm bg-transparent border-none focus:outline-none placeholder:text-gray-400"
                      />
                      {g === "fixes" && newCatName[g] && (
                        <label className="text-xs text-muted flex items-center gap-1.5">
                          {msg("budget.inputClient.jusqu_au")}
                          <input type="date" value={newCatExpiry[g]} onChange={(e) => setNewCatExpiry((x) => ({ ...x, [g]: e.target.value }))}
                            className={`${fieldBase} px-2 py-1 text-xs`} />
                        </label>
                      )}
                      {newCatName[g] && <Button variant="secondary" onClick={() => handleAddCategory(g)}>{msg("budget.privateInvestments.ajouter")}</Button>}
                    </div>
                  </div>
                </section>
              );
            })
          )}

          {/* Contrôle mensuel détaillé (registre ligne par ligne) */}
          {hasBalances && !check && <p role="status" className="text-small text-warning">{investError ?? "Contrôle du mois : montant investi du mois en cours de lecture."}</p>}
          {check && (
            <section aria-label={msg("budget.inputClient.controle_mensuel")} className={`card p-5 text-sm ${controlOk ? "" : "border-warning-line"}`}>
              <h2 className="font-semibold text-ink mb-3">{msg("budget.inputClient.controle_du_mois")}</h2>
              <dl className="space-y-1.5">
                {[
                  { label: msg("budget.inputClient.solde_en_debut_de"), value: Number(startBalance) },
                  { label: `+ Revenus de ${prevMonthLabel.toLowerCase()}`, value: prevMonthRevenus },
                  { label: msg("budget.inputClient.depenses_du_mois_fixes"), value: -depensesThisMonth },
                ].map((r) => (
                  <div key={r.label} className="flex justify-between text-muted"><dt>{r.label}</dt><dd className="tabular-nums"><Amount value={r.value} /></dd></div>
                ))}
                <div className="flex justify-between font-medium text-ink border-t border-line pt-1.5"><dt>{msg("budget.inputClient.solde_de_fin_attendu")}</dt><dd className="tabular-nums"><Amount value={subtotal} /></dd></div>
                {check.expectedEnd !== check.beforeInvest && (
                  <div className="flex justify-between text-muted"><dt>{msg("budget.inputClient.investi_ce_mois_ci")}</dt><dd className="tabular-nums"><Amount value={check.expectedEnd - check.beforeInvest} /></dd></div>
                )}
                <div className="flex justify-between font-medium text-ink border-t border-line pt-1.5"><dt>{msg("budget.inputClient.solde_de_fin_attendu_2")}</dt><dd className="tabular-nums"><Amount value={expectedEndBalance} /></dd></div>
                <div className="flex justify-between text-muted"><dt>{msg("budget.inputClient.solde_de_fin_saisi")}</dt><dd className="tabular-nums"><Amount value={Number(endBalance)} /></dd></div>
              </dl>
              {investedDetail.length > 0 && (
                <details className="mt-3">
                  <summary className="text-xs text-accent-strong cursor-pointer">Détail des {investedDetail.length} mouvement{investedDetail.length > 1 ? "s" : ""} d'investissement</summary>
                  <div className="mt-1 space-y-0.5 pl-2 border-l-2 border-line">
                    {investedDetail.map((d, i) => (
                      <div key={i} className="flex justify-between text-xs text-muted"><span>{d.label}</span><span className="tabular-nums"><Amount value={d.amount} /></span></div>
                    ))}
                  </div>
                </details>
              )}
              <p className={`mt-3 font-medium ${controlOk ? "text-positive" : "text-warning"}`}>
                {controlOk ? "✓ Le solde saisi correspond au solde attendu." : <>Écart de <span className="money tabular-nums">{ecart > 0 ? "+" : ""}{num(ecart, 2)} €</span>{` entre le solde attendu et le solde saisi — vérifiez les soldes, les revenus du mois précédent, les dépenses et les investissements.`}</>}
              </p>
            </section>
          )}
        </div>

        {/* ---------- Récapitulatif (fixe sur grand écran) ---------- */}
        <aside className="lg:sticky lg:top-6 space-y-4" aria-label={msg("budget.inputClient.recapitulatif_du_mois")}>
          <div className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{msg("budget.inputClient.recapitulatif")}</h2>
              {status}
            </div>
            <div className="mt-4">
              <div className="flex justify-between text-xs text-muted mb-1.5">
                <span>{msg("budget.inputClient.categories_renseignees")}</span>
                <span className="tabular-nums">{filled}/{fillable.length}</span>
              </div>
              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={fillable.length} aria-valuenow={filled} aria-label={msg("budget.inputClient.categories_renseignees")}>
                <div className="h-full w-full origin-left bg-accent-strong transition-transform" style={{ transform: `scaleX(${completion})` }} />
              </div>
            </div>
            <dl className="mt-5 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">{msg("budget.taxSheet.revenus")}</dt><dd className="tabular-nums"><Amount value={totals.revenus} /></dd></div>
              <div className="flex justify-between"><dt className="text-muted">{msg("budget.budgetClient.depenses_fixes")}</dt><dd className="tabular-nums"><Amount value={totals.fixes} /></dd></div>
              <div className="flex justify-between"><dt className="text-muted">{msg("budget.budgetClient.depenses_variables")}</dt><dd className="tabular-nums"><Amount value={totals.variables} /></dd></div>
              <div className="flex justify-between border-t border-line pt-2 font-medium"><dt>{msg("budget.inputClient.revenus_depenses")}</dt><dd className="tabular-nums"><Amount value={totals.revenus - depensesThisMonth} /></dd></div>
            </dl>
            <div className="mt-5 pt-4 border-t border-line text-sm">
              {check ? (
                <p className={controlOk ? "text-positive" : "text-warning"}>
                  {controlOk ? "✓ Soldes cohérents" : <>Écart de contrôle : <span className="money tabular-nums">{ecart > 0 ? "+" : ""}{num(ecart, 2)} €</span></>}
                </p>
              ) : (
                <p className="text-small text-muted">{msg("budget.inputClient.renseignez_les_deux_soldes")}</p>
              )}
            </div>
          </div>
          <Note>{msg("budget.inputClient.astuce_entree_passe_au")}</Note>
        </aside>
      </div>
    </div>
  );
}

