// Moteur de signaux — règles DÉTERMINISTES et testables (pas d'IA). Chaque signal explique
// son calcul avec les chiffres utilisés, renvoie vers la page concernée et peut être
// ignoré ou reporté. L'utilisateur active les règles et règle leurs seuils.
import { displayCategory } from "@/lib/budget/categoryNames";
import { formatDate, formatEur, formatNumber, num } from "@/lib/format";
export type Severity = "info" | "attention" | "action";
export type Insight = { ruleKey: string; subjectKey: string; severity: Severity; title: string; explanation: string; href: string; linkLabel: string };

export type RuleConfig = { enabled: boolean; threshold?: number; months?: number; days?: number };
export const RULES: Record<string, { label: string; description: string; defaults: RuleConfig }> = {
  budget_overrun: { label: "Limite indicative dépassée", description: "Une dépense variable dépasse sa limite indicative du mois de plus de X %.", defaults: { enabled: true, threshold: 10 } },
  savings_rate_low: { label: "Taux d'épargne bas", description: "Taux d'épargne sous X % pendant N mois consécutifs.", defaults: { enabled: true, threshold: 10, months: 3 } },
  stale_price: { label: "Prix périmé ou manquant", description: "Une position n'a pas de prix récent.", defaults: { enabled: true } },
  entry_incomplete: { label: "Saisie incomplète", description: "Le mois précédent n'a pas de soldes ou de montants saisis.", defaults: { enabled: true } },
  allocation_drift: { label: "Écart d'allocation", description: "Une classe d'actifs s'écarte de la cible de plus de X points.", defaults: { enabled: true, threshold: 5 } },
  tax_deadline: { label: "Échéance fiscale", description: "Il reste de la marge d'épargne-pension et la date limite approche (N jours).", defaults: { enabled: true, days: 45 } },
  goal_off_track: { label: "Objectif compromis", description: "La dernière simulation donne moins de X % de chances d'atteindre un objectif.", defaults: { enabled: true, threshold: 50 } },
  employer_vesting: { label: "Actions de l'employeur : acquisition", description: "Des actions deviennent les vôtres (vesting) dans les N jours.", defaults: { enabled: true, days: 30 } },
  employer_lockup: { label: "Actions de l'employeur : fin de blocage", description: "La période d'indisponibilité d'un lot se termine dans les N jours.", defaults: { enabled: true, days: 30 } },
  employer_concentration: { label: "Concentration sur l'employeur", description: "Les actions de votre employeur dépassent X % de votre patrimoine net.", defaults: { enabled: true, threshold: 10 } },
  reserve_low: { label: "Réserve sous le seuil", description: "Une réserve (fonds d'urgence) couvre moins de N mois de charges fixes.", defaults: { enabled: true, months: 3 } },
  goal_plan_risk: { label: "Objectif en retard", description: "Le versement prévu d'un objectif ne suffit plus pour la date visée.", defaults: { enabled: true } },
  employer_window: { label: "Fenêtre de souscription", description: "La prochaine fenêtre de souscription du plan (saisie par vous) arrive dans les N jours.", defaults: { enabled: true, days: 30 } },
};
export function ruleConfig(key: string, prefs?: Record<string, Partial<RuleConfig>>): RuleConfig {
  return { ...RULES[key].defaults, ...(prefs?.[key] ?? {}) };
}

const eur = (v: number) => formatEur(v, 0);
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export type InsightContext = {
  now: Date;
  budgetRows: { name: string; budget: number | null; actual: number }[];          // mois en cours
  closedMonths: { year: number; month: number; savingsRate: number | null; hasEntries: boolean; hasBalances: boolean }[]; // chronologique
  /** compte neuf : aucun mois terminé n'a de saisie ni de solde */ brandNew?: boolean;
  holdings: { name: string; status: "ok" | "stale" | "missing_price" | "missing_rate"; priceDate: string | null }[];
  drift: { bucket: string; pct: number; target: number; drift: number }[];
  pension: { remaining: number; deadline: Date | null } | null;
  simulatedGoals: { name: string; probability: number; at: string }[];
  // Moteur d'objectifs (Projets & objectifs)
  goals?: { id: string; name: string; type: string; feasibility: string; current: number | null; required: number | null; planned: number | null }[];
  avgFixed?: number | null;
  employer?: {
    events: { date: string; kind: "vesting" | "lockup_end"; lotId: string; name: string; quantity: number }[];
    concentrationPct: number | null;            // % du patrimoine net
    windows: { plan: string; date: string }[];  // fenêtres de souscription saisies
    missingValue: string[];                     // lots acquis sans valeur à l'acquisition
  };
};

export function evaluateInsights(ctx: InsightContext, prefs?: Record<string, Partial<RuleConfig>>): Insight[] {
  const out: Insight[] = [];
  const cfg = (k: string) => ruleConfig(k, prefs);
  const ym = `${ctx.now.getFullYear()}-${String(ctx.now.getMonth() + 1).padStart(2, "0")}`;

  if (cfg("budget_overrun").enabled) {
    const t = cfg("budget_overrun").threshold ?? 10;
    for (const r of ctx.budgetRows) {
      if (!r.budget || r.budget <= 0) continue;
      const over = (r.actual / r.budget - 1) * 100;
      if (over > t) out.push({ ruleKey: "budget_overrun", subjectKey: `${ym}:${r.name}`, severity: over > 2 * t ? "action" : "attention",
        title: `${displayCategory(r.name)} : limite indicative dépassée de ${num(over, 0)} %`,
        explanation: `Dépensé ${eur(r.actual)} pour une limite indicative de ${eur(r.budget)} ce mois-ci (seuil d'alerte : +${t} %).`, href: "/plan", linkLabel: "Voir le flux" });
    }
  }

  if (cfg("reserve_low").enabled && ctx.avgFixed && ctx.avgFixed > 0) {
    const n = cfg("reserve_low").months ?? 3;
    for (const g of (ctx.goals ?? []).filter((x) => x.type === "reserve" && x.current != null)) {
      const months = g.current! / ctx.avgFixed;
      if (months < n) out.push({ ruleKey: "reserve_low", subjectKey: `${ym}:${g.id}`, severity: months < n / 2 ? "action" : "attention",
        title: `${g.name} : passé sous ${n} mois de charges`,
        explanation: `${eur(g.current!)} couvrent ${num(months, 1)} mois de charges fixes moyennes (${eur(ctx.avgFixed)} par mois, 3 à 6 derniers mois saisis).`, href: `/plan/annuel?objectif=${g.id}`, linkLabel: "Voir l'objectif" });
    }
  }
  if (cfg("goal_plan_risk").enabled) {
    for (const g of (ctx.goals ?? []).filter((x) => x.feasibility === "at_risk" || x.feasibility === "not_feasible")) {
      out.push({ ruleKey: "goal_plan_risk", subjectKey: `${ym}:${g.id}`, severity: g.feasibility === "not_feasible" ? "action" : "attention",
        title: `${g.name} : ${g.feasibility === "not_feasible" ? "hors de portée au rythme actuel" : "en retard sur le plan"}`,
        explanation: `Versement requis ${g.required != null ? eur(g.required) : "—"} par mois, prévu ${g.planned != null ? eur(g.planned) : "—"}.`, href: `/plan/annuel?objectif=${g.id}`, linkLabel: "Voir les options" });
    }
  }

  if (cfg("savings_rate_low").enabled) {
    const t = cfg("savings_rate_low").threshold ?? 10, n = cfg("savings_rate_low").months ?? 3;
    const known = ctx.closedMonths.filter((m) => m.savingsRate != null).slice(-n);
    if (known.length === n && known.every((m) => (m.savingsRate as number) < t)) {
      const last = known[known.length - 1];
      out.push({ ruleKey: "savings_rate_low", subjectKey: `${last.year}-${last.month}`, severity: "attention",
        title: `Taux d'épargne sous ${t} % depuis ${n} mois`,
        explanation: `Taux d'épargne : ${known.map((m) => `${MONTHS[m.month - 1]} ${num((m.savingsRate as number), 1)} %`).join(", ")} (épargne = variation des soldes + investi net, ÷ revenus).`,
        href: "/plan/analyse", linkLabel: "Analyser" });
    }
  }

  if (cfg("stale_price").enabled) {
    const bad = ctx.holdings.filter((h) => h.status !== "ok");
    if (bad.length) out.push({ ruleKey: "stale_price", subjectKey: bad.map((b) => b.name).sort().join("|"), severity: bad.some((b) => b.status !== "stale") ? "attention" : "info",
      title: `${bad.length} prix à mettre à jour`,
      explanation: bad.map((b) => `${b.name} : ${b.status === "stale" ? `prix du ${b.priceDate ? formatDate(b.priceDate) : "?"}` : b.status === "missing_rate" ? "taux de change manquant" : "aucun prix"}`).join(" ; ") + ".",
      href: "/patrimoine/investissements?vue=positions", linkLabel: "Voir les positions" });
  }

  // Compte neuf (premier mois en cours) : rien n'est en retard
  if (cfg("entry_incomplete").enabled && !ctx.brandNew) {
    const prev = ctx.closedMonths[ctx.closedMonths.length - 1];
    const py = ctx.now.getMonth() === 0 ? ctx.now.getFullYear() - 1 : ctx.now.getFullYear(), pm = ctx.now.getMonth() === 0 ? 12 : ctx.now.getMonth();
    const isPrev = prev && prev.year === py && prev.month === pm;
    const missing = !isPrev ? ["aucun montant"] : [...(!prev.hasEntries ? ["aucun montant"] : []), ...(!prev.hasBalances ? ["soldes de compte"] : [])];
    if (missing.length) out.push({ ruleKey: "entry_incomplete", subjectKey: `${py}-${pm}`, severity: "action",
      title: `Saisie de ${MONTHS[pm - 1]} incomplète`, explanation: `Manque : ${missing.join(", ")}. Sans soldes, l'épargne du mois reste inconnue.`,
      href: `/input?periode=${py}-${String(pm).padStart(2, "0")}`, linkLabel: "Compléter" });
  }

  if (cfg("allocation_drift").enabled) {
    const t = cfg("allocation_drift").threshold ?? 5;
    for (const d of ctx.drift) if (Math.abs(d.drift) > t) out.push({ ruleKey: "allocation_drift", subjectKey: `${ym}:${d.bucket}`, severity: "info",
      title: `${d.bucket} : ${d.drift > 0 ? "+" : "−"}${num(Math.abs(d.drift), 1)} pt par rapport à la cible`,
      explanation: `${num(d.pct, 1)} % du portefeuille pour une cible de ${d.target} % (seuil : ${t} pt).`, href: "/patrimoine/investissements?vue=repartition", linkLabel: "Voir l'allocation" });
  }

  if (cfg("tax_deadline").enabled && ctx.pension?.deadline && ctx.pension.remaining > 0) {
    const days = Math.ceil((ctx.pension.deadline.getTime() - ctx.now.getTime()) / 86_400_000);
    const lim = cfg("tax_deadline").days ?? 45;
    if (days >= 0 && days <= lim) out.push({ ruleKey: "tax_deadline", subjectKey: `pension:${ctx.pension.deadline.getFullYear()}`, severity: days <= 14 ? "action" : "attention",
      title: `Épargne-pension : ${eur(ctx.pension.remaining)} de marge, ${days} jour${days > 1 ? "s" : ""} restants`,
      explanation: `Date limite de versement : ${formatDate(ctx.pension.deadline)} (paramètre fiscal de l'année).`, href: "/patrimoine/epargne-pension", linkLabel: "Voir l'épargne-pension" });
  }

  if (cfg("goal_off_track").enabled) {
    const t = cfg("goal_off_track").threshold ?? 50;
    for (const g of ctx.simulatedGoals) if (g.probability * 100 < t) out.push({ ruleKey: "goal_off_track", subjectKey: `${g.name}:${g.at.slice(0, 10)}`, severity: "attention",
      title: `« ${g.name} » : ${Math.round(g.probability * 100)} % de chances`,
      explanation: `Selon la simulation du ${formatDate(g.at)} (seuil : ${t} %). Relancez-la après tout changement d'épargne.`, href: "/plan/projection", linkLabel: "Simuler" });
  }

  // Actions de l'employeur — aucun montant dans les textes (quantités et pourcentages seulement)
  const emp = ctx.employer;
  if (emp) {
    const daysTo = (d: string) => Math.ceil((Date.parse(d + "T12:00:00") - ctx.now.getTime()) / 86_400_000);
    const fmt = (d: string) => formatDate(d + "T12:00:00");
    const qty = (q: number) => formatNumber(q, 4);
    for (const [rule, kind] of [["employer_vesting", "vesting"], ["employer_lockup", "lockup_end"]] as const) {
      if (!cfg(rule).enabled) continue;
      const lim = cfg(rule).days ?? 30;
      for (const e of emp.events.filter((x) => x.kind === kind)) {
        const d = daysTo(e.date);
        if (d < 0 || d > lim) continue;
        out.push({ ruleKey: rule, subjectKey: `${e.lotId}:${e.date}`, severity: "info",
          title: kind === "vesting" ? `${qty(e.quantity)} action${e.quantity > 1 ? "s" : ""} ${e.name} deviennent les vôtres le ${fmt(e.date)}` : `Fin de la période de blocage de ${qty(e.quantity)} action${e.quantity > 1 ? "s" : ""} ${e.name} dans ${d} jour${d > 1 ? "s" : ""}`,
          explanation: kind === "vesting" ? "À cette date, elles entrent dans votre patrimoine. Pensez à indiquer leur valeur à l'acquisition (visible sur votre fiche de paie ou le relevé du plan)." : `Le ${fmt(e.date)}, ces actions deviennent disponibles à la vente.`,
          href: "/patrimoine/actions-employeur", linkLabel: "Voir les actions de l'employeur" });
      }
    }
    if (cfg("employer_concentration").enabled && emp.concentrationPct != null) {
      const t = cfg("employer_concentration").threshold ?? 10;
      if (emp.concentrationPct > t) out.push({ ruleKey: "employer_concentration", subjectKey: `conc:${Math.floor(emp.concentrationPct / 5) * 5}`, severity: "attention",
        title: `Les actions de votre employeur pèsent ${num(emp.concentrationPct, 1)} % de votre patrimoine net`,
        explanation: `Seuil : ${t} %. Votre salaire et une partie de votre patrimoine dépendent alors de la même entreprise.`, href: "/patrimoine/actions-employeur", linkLabel: "Voir la concentration" });
    }
    if (cfg("employer_window").enabled) {
      const lim = cfg("employer_window").days ?? 30;
      for (const w of emp.windows) {
        const d = daysTo(w.date);
        if (d >= 0 && d <= lim) out.push({ ruleKey: "employer_window", subjectKey: `${w.plan}:${w.date}`, severity: "info",
          title: `Fenêtre de souscription « ${w.plan} » le ${fmt(w.date)}`, explanation: "Date saisie dans vos plans d'entreprise.", href: "/patrimoine/actions-employeur", linkLabel: "Voir le plan" });
      }
    }
    if (emp.missingValue.length) out.push({ ruleKey: "stale_price", subjectKey: `emp-missing:${emp.missingValue.join(",")}`, severity: "attention",
      title: `Valeur à l'acquisition à compléter : ${emp.missingValue.join(", ")}`,
      explanation: "Sans elle, l'apport de votre employeur et le rendement des placements (TWR) ne peuvent pas être calculés.", href: "/patrimoine/investissements?vue=operations", linkLabel: "Compléter" });
  }

  const order: Record<Severity, number> = { action: 0, attention: 1, info: 2 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

export type InsightStateRow = { ruleKey: string; subjectKey: string; status: string; snoozedUntil: string | null };
export function applyStates(list: Insight[], states: InsightStateRow[], now: Date) {
  return list.filter((i) => {
    const s = states.find((x) => x.ruleKey === i.ruleKey && x.subjectKey === i.subjectKey);
    if (!s) return true;
    if (s.status === "dismissed") return false;
    return !!s.snoozedUntil && new Date(s.snoozedUntil) <= now;
  });
}
