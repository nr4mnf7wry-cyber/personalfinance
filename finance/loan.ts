export type LoanState = {
  monthsElapsed: number;
  monthsRemaining: number;
  totalInterest: number;   // intérêts totaux sur toute la durée (théorique)
  totalPaid: number;       // mensualité x durée
  remainingBalance: number; // solde restant dû aujourd'hui (théorique)
  payoffDate: Date;        // date du dernier paiement théorique
  progressPct: number;     // % du prêt remboursé (en durée)
};

export function computeLoanState(
  amount: number,
  interestRatePct: number,
  durationMonths: number,
  monthlyPayment: number,
  startDate: Date,
  prepayments: number = 0,
  asOfDate: Date = new Date()
): LoanState {
  const monthsElapsedRaw =
    (asOfDate.getFullYear() - startDate.getFullYear()) * 12 + (asOfDate.getMonth() - startDate.getMonth());
  const monthsElapsed = Math.min(Math.max(monthsElapsedRaw, 0), durationMonths);
  const monthsRemaining = durationMonths - monthsElapsed;

  const totalPaid = monthlyPayment * durationMonths;
  const totalInterest = totalPaid - amount;

  const monthlyRate = interestRatePct / 100 / 12;
  let remainingBalance: number;
  if (monthlyRate === 0) {
    remainingBalance = amount - monthlyPayment * monthsElapsed;
  } else {
    const factor = Math.pow(1 + monthlyRate, monthsElapsed);
    remainingBalance = amount * factor - monthlyPayment * ((factor - 1) / monthlyRate);
  }
  // Un remboursement anticipé réduit directement le capital restant dû
  // (échéancier théorique inchangé — approximation raisonnable pour un suivi personnel)
  remainingBalance = Math.max(remainingBalance - prepayments, 0);

  const payoffDate = new Date(startDate.getFullYear(), startDate.getMonth() + durationMonths - 1, 1);
  const progressPct = durationMonths > 0 ? (monthsElapsed / durationMonths) * 100 : 0;

  return { monthsElapsed, monthsRemaining, totalInterest, totalPaid, remainingBalance, payoffDate, progressPct };
}

// Date de fin théorique du prêt (utilisée comme expiresAt de la catégorie liée)
export function computeLoanEndDate(startDate: Date, durationMonths: number): Date {
  return new Date(startDate.getFullYear(), startDate.getMonth() + durationMonths - 1, 1);
}

export const DEBT_TYPE_LABELS: Record<string, string> = {
  car: "Voiture",
  house: "Maison",
  personal: "Prêt personnel",
  real_estate_investment: "Investissement immobilier",
  other: "Autre",
};

export type ScheduleRow = { date: Date; payment: number; interest: number; principal: number; balance: number };

/**
 * Échéancier à partir du capital restant dû (mensualité constante, taux annuel nominal / 12).
 * S'arrête quand le capital est remboursé (dernière mensualité ajustée) ; plafonné à 600 mois.
 */
export function amortizationSchedule(balance: number, ratePct: number, monthlyPayment: number, firstDate: Date): ScheduleRow[] {
  const r = ratePct / 100 / 12;
  const rows: ScheduleRow[] = [];
  let b = balance;
  for (let k = 0; b > 0.005 && k < 600; k++) {
    const interest = b * r;
    if (monthlyPayment <= interest) break; // mensualité insuffisante : pas d'échéancier fiable
    const payment = Math.min(monthlyPayment, b + interest);
    const principal = payment - interest;
    b = Math.max(b - principal, 0);
    rows.push({ date: new Date(firstDate.getFullYear(), firstDate.getMonth() + k, 1), payment, interest, principal, balance: b });
  }
  return rows;
}

/** Remboursement anticipé : mensualité inchangée, durée raccourcie. Intérêts économisés et nouvelle fin. */
export function simulatePrepayment(balance: number, ratePct: number, monthlyPayment: number, extra: number, firstDate: Date) {
  const before = amortizationSchedule(balance, ratePct, monthlyPayment, firstDate);
  const after = amortizationSchedule(Math.max(balance - extra, 0), ratePct, monthlyPayment, firstDate);
  const sumI = (rows: ScheduleRow[]) => rows.reduce((s, x) => s + x.interest, 0);
  return {
    interestBefore: sumI(before), interestAfter: sumI(after), interestSaved: sumI(before) - sumI(after),
    endBefore: before.length ? before[before.length - 1].date : null, endAfter: after.length ? after[after.length - 1].date : null,
    monthsSaved: before.length - after.length,
  };
}
