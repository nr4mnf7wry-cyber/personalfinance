// Types et constantes partagés par l'analyse du budget (components/budget/DashboardAnalyse.tsx).
import type { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

type Snapshot = ReturnType<typeof useWealthSnapshot>;
export type Entries = Snapshot["entries"];
export type Categories = Snapshot["categories"];
export type MonthTotalsList = Snapshot["monthTotals"];
export type Transactions = Snapshot["transactions"];
export type SnapshotRates = Snapshot["rates"];
export type SelMonth = number | "all";

const now = new Date();
export const CURRENT_YEAR = now.getFullYear();
export const CURRENT_MONTH = now.getMonth() + 1;
export const ALL_MONTHS = "all";
