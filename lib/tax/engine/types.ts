// Types publics du moteur fiscal (réexportés par lib/tax/engine.ts).
export type LineStatus = "saisi" | "repris" | "calcule" | "estime" | "a_verifier" | "manquant" | "provisoire";
export const STATUS_LABEL: Record<LineStatus, string> = {
  saisi: "Saisi", repris: "Repris", calcule: "Calculé", estime: "Estimé", a_verifier: "À vérifier", manquant: "Manquant", provisoire: "Provisoire",
};
export type TraceInput = { label: string; value: number | string | null; source: string };
export type UsedParam = { key: string; label: string; value: number | null; status: string; sourceLabel: string; sourceUrl: string; checkedAt: string | null; provisional: boolean };
export type Line = {
  id: string; section: "revenus" | "deductions" | "placements" | "autres" | "calcul";
  label: string; amount: number | null; status: LineStatus;
  treatment: string;                 // traitement fiscal en clair
  source: string;                    // module ou saisie d'origine
  rule: string;                      // calcul appliqué
  inputs: TraceInput[]; params: UsedParam[]; person?: number; note?: string;
};

export type AppTaxData = {
  // Placements (calculés par lib/tax/investments.ts — source unique)
  pensionSavingsFromInvestments: number | null;   // versements épargne-pension de l'année (personne 1)
  pensionSavingsByPerson?: (number | null)[];      // compte à deux : versements de chacun (remplace le champ précédent)
  dividends: { gross: number; withheld: number; recoverable: number | null; reason?: string } | null;
  regulatedInterest: { holder: string; gross: number; exempt: number; taxable: number; withheld: number }[];
  // épargne réglementée saisie mais paramètre de l'année absent (non répartie par personne)
  regulatedInterestMissing?: { gross: number; withheld: number; reason?: string } | null;
  otherInterest: { gross: number; withheld: number } | null;
  tob: { paid: number } | null;
  reynders: number | null;
  cgt: { estimatedTax: number | null; withheld: number; net: number; exemption: number | null; unusedExemption: number | null; ratePct: number | null; reason?: string; incomplete?: string[] } | null;
  unrealizedGain: number | null;                  // plus-value latente approximative (valeur − prix d'acquisition)
  securitiesAccountValue: number | null;          // approximation de la valeur moyenne (taxe sur comptes-titres)
  securitiesAccounts?: { label: string; value: number }[]; // compte à deux : le seuil de la taxe s'apprécie compte par compte
  employerEquity: { recognized: number; estimated: number; payrollWithheld: number } | null;
  // Dettes : intérêts et capital remboursés dans l'année par prêt
  loans: { debtId: string; label: string; type: string; startYear: number; interest: number; capital: number }[];
  // Budget : dépenses annuelles par catégorie (estimation indicative des taxes indirectes)
  expensesByCategory: Record<string, number>;
  // Mois de l'année avec transactions soumises à la TOB (cash-flow)
  tobByMonth: number[];
};
export const emptyAppData = (): AppTaxData => ({
  pensionSavingsFromInvestments: null, dividends: null, regulatedInterest: [], otherInterest: null, tob: null, reynders: null, cgt: null,
  securitiesAccountValue: null, unrealizedGain: null, employerEquity: null, loans: [], expensesByCategory: {}, tobByMonth: Array(12).fill(0),
});

export type PersonResult = {
  label: string; factor: number; gross: number | null; ssc: number | null; profCosts: number | null; profCostsMethod: "forfait" | "reels" | null;
  netProfessional: number; realEstate: number; replacement: number; other: number; quotientIn: number; taxable: number;
  scaleTax: number; tfs: number; tfsReduction: number; basicTax: number; reductions: number; workBonus: number; afterReductions: number;
  separate: number; municipal: number | null; total: number; marginalBracketPct: number | null;
};
export type TaxResult = {
  incomeYear: number; assessmentYear: number; joint: boolean | null; complete: boolean; provisional: boolean;
  persons: PersonResult[]; lines: Line[];
  ipp: { total: number; credits: number; result: number; municipalMissing: boolean };
  burden: { key: string; label: string; amount: number; status: LineStatus }[];
  totalBurden: number; grossIncome: number; averageRate: number | null; marginalRate: number | null; netDisposable: number;
  alreadyPaid: number; stillDue: number;
  waterfall: { label: string; value: number; kind: "start" | "minus" | "plus" | "subtotal" | "end" }[];
  monthly: { month: number; paid: number; projected: number }[];
  warnings: { text: string; step?: string }[];
  params: UsedParam[]; toCheck: number; missingParams: string[];
  assessmentBy: string | null;
};
