export type LoanState = {
  monthsElapsed: number;
  monthsRemaining: number;
  totalInterest: number;   // intérêts totaux sur toute la durée (théorique)
  totalPaid: number;       // mensualité x durée
  remainingBalance: number; // solde restant dû à la date (remboursements anticipés datés déduits)
  payoffDate: Date;        // date du dernier paiement théorique
  progressPct: number;     // % du prêt remboursé (en durée)
  insufficientPayment: boolean; // la mensualité ne couvre pas les intérêts : le solde augmente
  paymentMismatch: boolean;     // mensualité à plus de 1 % de l'annuité, ou reliquat à l'échéance > une mensualité
  annuityPayment: number | null; // mensualité théorique (formule de l'annuité, taux annuel / 12)
};

export type LoanPrepayment = { amount: number; date?: Date | string | null };
export type LoanTerms = {
  amount: number; interestRatePct: number; durationMonths: number; monthlyPayment: number;
  startDate: Date | string; prepayments?: LoanPrepayment[];
};
export type LoanRow = { date: Date; payment: number; interest: number; principal: number; prepayment: number; balance: number };

const monthIndex = (d: Date, start: Date) => (d.getFullYear() - start.getFullYear()) * 12 + (d.getMonth() - start.getMonth());
const asDate = (d: Date | string) => (d instanceof Date ? d : new Date(d));

/**
 * Source unique de l'état d'un prêt : rejoue l'échéancier mois par mois.
 * • Mensualité k (k = 1..durée) datée du 1er du mois « début + k » ; comptée dès ce mois.
 * • Remboursement anticipé : appliqué dans son mois, après la mensualité ; mensualité inchangée,
 *   durée raccourcie (même hypothèse que simulatePrepayment). Sans date : appliqué à la date de calcul.
 * • Un remboursement total (clôture) ramène le solde à 0 : plus aucune mensualité ensuite.
 * • À l'échéance, la dernière mensualité absorbe l'arrondi (reliquat ≤ une mensualité) ;
 *   au-delà, le reliquat est conservé et signalé (paymentMismatch).
 * `asOf` absent : échéancier complet (tous les remboursements anticipés connus).
 */
export function loanTimeline(loan: LoanTerms, asOf?: Date) {
  const start = asDate(loan.startDate);
  const N = loan.durationMonths, M = loan.monthlyPayment, r = loan.interestRatePct / 100 / 12;
  const lastMonth = asOf ? Math.min(Math.max(monthIndex(asOf, start), 0), N) : N;
  const undatedAt = Math.min(Math.max(monthIndex(asOf ?? new Date(), start), 0), lastMonth);
  const prepAt = new Map<number, number>();
  for (const p of loan.prepayments ?? []) {
    const d = p.date != null ? asDate(p.date) : null;
    if (d && asOf && d.getTime() > asOf.getTime()) continue; // remboursement postérieur à la date de calcul
    const m = d ? Math.min(Math.max(monthIndex(d, start), 0), lastMonth) : undatedAt;
    prepAt.set(m, (prepAt.get(m) ?? 0) + p.amount);
  }
  const rows: LoanRow[] = [];
  let b = Math.max(loan.amount - (prepAt.get(0) ?? 0), 0);
  let insufficientPayment = false, paymentMismatch = false;
  for (let k = 1; k <= lastMonth && b > 0.005; k++) {
    const interest = b * r;
    if (M <= interest) insufficientPayment = true;
    let payment = Math.min(M, b + interest);
    let next = b + interest - payment;
    if (k === N && next > 0.005) {
      if (next <= M) { payment += next; next = 0; } else paymentMismatch = true;
    }
    const prepayment = Math.min(prepAt.get(k) ?? 0, next);
    next -= prepayment;
    rows.push({ date: new Date(start.getFullYear(), start.getMonth() + k, 1), payment, interest, principal: payment - interest, prepayment, balance: next });
    b = next;
  }
  if (b > 0.005 && lastMonth < N && M <= b * r) insufficientPayment = true;
  const annuityPayment = N > 0 ? (r === 0 ? loan.amount / N : (loan.amount * r) / (1 - Math.pow(1 + r, -N))) : null;
  // mensualité saisie à plus de 1 % de l'annuité (au-delà d'un simple arrondi) : information
  if (annuityPayment != null && Math.abs(M - annuityPayment) > 0.01 * annuityPayment) paymentMismatch = true;
  return { rows, balance: b > 0.005 ? b : 0, monthsElapsed: lastMonth, insufficientPayment, paymentMismatch, annuityPayment };
}

/** État du prêt à une date (solde, durée écoulée, drapeaux). */
export function loanStateAt(loan: LoanTerms, asOfDate: Date = new Date()): LoanState {
  const start = asDate(loan.startDate);
  const t = loanTimeline(loan, asOfDate);
  const N = loan.durationMonths;
  const totalPaid = loan.monthlyPayment * N;
  return {
    monthsElapsed: t.monthsElapsed, monthsRemaining: N - t.monthsElapsed,
    totalInterest: totalPaid - loan.amount, totalPaid, remainingBalance: t.balance,
    payoffDate: new Date(start.getFullYear(), start.getMonth() + N - 1, 1),
    progressPct: N > 0 ? (t.monthsElapsed / N) * 100 : 0,
    insufficientPayment: t.insufficientPayment, paymentMismatch: t.paymentMismatch, annuityPayment: t.annuityPayment,
  };
}

/** Compatibilité : `prepayments` = montant total (appliqué à la date de calcul) ou liste datée. */
export function computeLoanState(
  amount: number,
  interestRatePct: number,
  durationMonths: number,
  monthlyPayment: number,
  startDate: Date,
  prepayments: number | LoanPrepayment[] = 0,
  asOfDate: Date = new Date()
): LoanState {
  const list = typeof prepayments === "number" ? (prepayments ? [{ amount: prepayments }] : []) : prepayments;
  return loanStateAt({ amount, interestRatePct, durationMonths, monthlyPayment, startDate, prepayments: list }, asOfDate);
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
