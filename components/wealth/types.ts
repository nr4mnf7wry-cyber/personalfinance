export type Valuation = { id: string; date: string; estimatedValue: number; note?: string | null };
export type Asset = { sharedFrom?: string | null;
  id: string; name: string; kind: string | null; amountInvested: number; currency: string; startDate: string;
  evolutionPct: number | null; ownershipPct: number; notes?: string | null; closedAt: string | null; closedAmount: number | null; valuations: Valuation[]; ownerId?: string | null;
};
export type Loan = {
  id: string; name: string; type: string; startDate: string; amount: number; interestRatePct: number; durationMonths: number; monthlyPayment: number;
  notes?: string | null; assetId: string | null; ownerId?: string | null; prepayments: { id: string; date: string; amount: number; note?: string | null }[];
};
