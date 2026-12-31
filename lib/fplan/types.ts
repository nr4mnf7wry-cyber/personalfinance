// Plan pluriannuel — types du domaine (pur, sans React ni Prisma). Contrat partagé : /plan/SPEC.md.
//  • Montants en euros (nombres) ; arrondi au centime (r2) en sortie seulement ; l'arrondi « plan » (roundTo)
//    ne s'applique qu'aux chiffres de référence/plan montrés, jamais au réel.
//  • Donnée manquante = null + drapeau (flags), jamais 0.
//  • Chaque calcul rend une trace `explain` (tiroir de l'interface) : étapes, mois utilisés, drapeaux.
export type Group = "revenus" | "fixes" | "variables" | "projets";
export type LandingMethod = "schedule" | "seasonal" | "run_rate" | "last_year" | "manual";
export type PhasingRule = { kind: "even" } | { kind: "seasonal" } | { kind: "months"; months: number[] } | { kind: "schedule" };
/** Clé stable d'une ligne : « rev:salary:<personId> », « rev:salary:<personId>:gross » (mémo, hors totaux), « fix:fc:<fixedCostId> »,
 *  « fix:cat:<catégorie> », « var:cat:<catégorie> », « proj:goal:<goalId> », « rev:cat:<catégorie> », « rev:other:<id> », « rev:inv:<kind> », « fix:tax:<kind> ». */
export type LineKey = string;
export type Pillar = "essentiel" | "plaisir" | "culture" | "imprevu";
export type PlanLine = {
  key: LineKey; group: Group; label: string; parent?: LineKey; pillar?: Pillar | null;
  person?: string | null; method: LandingMethod; methodOverridden?: boolean; phasing: PhasingRule;
  source: { kind: "category" | "fixed_cost" | "salary" | "tax" | "investment_income" | "project" | "manual"; id?: string };
};
/** Réel d'un mois pour une ligne. amount null = inconnu (jamais 0). complete = soldes de fin de mois confirmés. */
export type MonthActual = { year: number; month: number; amount: number | null; complete: boolean; /** compte à deux : une seule personne avait commencé ses saisies */ partial?: boolean };
/** Montant futur connu (charge fixe : fréquence, fin ; salaire ; dépense prévue ; projet).
 *  kind (facultatif) : « recurring » = montant récurrent connu (suivi par la méthode « schedule ») ;
 *  « one_off » (défaut) = ponctuel : toujours ajouté en plus, jamais moyenné. */
export type ScheduleItem = { year: number; month: number; amount: number; kind?: "recurring" | "one_off"; label?: string };
export type DriverType = "indexation" | "raise" | "bonus" | "inflation" | "inflation_pillar" | "inflation_category" | "contract_change" | "tax" | "investment_income";
/** Hypothèse d'une année. value : % pour indexation, raise, inflation, inflation_pillar, inflation_category, contract_change ; montant annuel (€) pour bonus/tax/investment_income.
 *  value null = « à compléter » (jamais remplacé en silence). target : clé de ligne, catégorie, pilier ou personne selon le type. */
export type Driver = {
  type: DriverType; year: number; value: number | null; month?: number | null; target?: string | null;
  source?: { label: string; url?: string; date: string } | null;
};
export type LifeEventEffect = { line: LineKey | { newLine: PlanLine }; kind: "start" | "stop" | "change"; amountPerMonth?: number; pct?: number };
export type LifeEvent = { id: string; date: string /* AAAA-MM */; label: string; effects: LifeEventEffect[] };
export type Override = { line: LineKey; year: number; value: number; note?: string | null; baseRefAtOverride: number | null };
export type AllocationBucket = "reserve" | "pension" | "goals" | "investments" | "prepayment";
export type PlanSettings = {
  horizon: number; /* 1..10 */ planningMonth: number; defaultMethod: Record<Group | "salary", LandingMethod>; runRateMonths: number;
  incompleteMonths: "exclude" | "flag_only"; seasonality: boolean; seasonalityRefYear: number | null; roundTo: number;
  allocation: { reserveMonths: number | null; order: AllocationBucket[]; pensionAmount: number | null; prepayment: number | null };
};

/** Trace d'un calcul (tiroir « comment est calculé ce chiffre »). */
export type ExplainStep = { label: string; value: number | null };
export type Explain = { steps: ExplainStep[]; monthsUsed: string[]; flags: string[] };
export type AsOf = { year: number; month: number /* dernier mois complet, 0 = aucun */ };
