import clsx from "clsx";
import { formatDayMonth } from "@/lib/format";

// Statut de donnée — même vocabulaire partout. Le texte porte le sens (la couleur ne fait que l'appuyer).
//  live      : cours du jour (fournisseur)          nav     : valeur liquidative datée (« VNI 18/12 »)
//  stale     : prix périmé                           manual  : saisi à la main
//  estimate  : estimation (valorisation non cotée)   simulation : résultat de simulation, pas un chiffre réel
//  check     : à vérifier (paramètre fiscal non confirmé)   missing : donnée manquante
export type DataStatus = "live" | "nav" | "stale" | "manual" | "estimate" | "simulation" | "check" | "missing";

const STYLE: Record<DataStatus, string> = {
  live: "bg-positive-soft text-positive",
  nav: "bg-info-soft text-info",
  stale: "bg-warning-soft text-warning",
  manual: "bg-gray-100 text-gray-600",
  estimate: "bg-cream text-accent-strong",
  simulation: "bg-info-soft text-info",
  check: "bg-warning-soft text-warning",
  missing: "bg-negative-soft text-negative",
};
const LABEL: Record<DataStatus, string> = {
  live: "En direct", nav: "VNI", stale: "Périmé", manual: "Manuel", estimate: "Estimation",
  simulation: "Simulation", check: "À vérifier", missing: "Manquant",
};
const HELP: Record<DataStatus, string> = {
  live: "Cours récent fourni automatiquement.",
  nav: "Valeur liquidative publiée par le gestionnaire, à la date indiquée.",
  stale: "Le dernier prix connu est trop ancien : la valeur peut être fausse.",
  manual: "Valeur saisie à la main.",
  estimate: "Estimation, pas une valeur de marché.",
  simulation: "Résultat de simulation, pas un chiffre réel.",
  check: "Paramètre à confirmer auprès de la source officielle.",
  missing: "Donnée absente : exclue des totaux.",
};

/** Badge de statut. `date` complète le libellé (« VNI 18/12 », « Périmé 02/11 »). */
export default function StatusBadge({ status, date, className }: { status: DataStatus; date?: string | Date | null; className?: string }) {
  const d = date ? new Date(date) : null;
  const short = d && !isNaN(d.getTime()) ? formatDayMonth(d) : null;
  const text = `${LABEL[status]}${short ? ` ${short}` : ""}`;
  return (
    <span title={HELP[status]} className={clsx("inline-flex items-center rounded px-1.5 py-0.5 text-caption font-medium whitespace-nowrap", STYLE[status], className)}>
      {text}
      <span className="sr-only"> — {HELP[status]}</span>
    </span>
  );
}

/** Correspondance avec les statuts de valorisation de lib/finance/valuation.ts. */
// statuts : ok | stale | missing_price | missing_rate ; sources : market | eodhd (VNI) | manual | statement
export function statusFromValuation(s: string | null | undefined, source?: string | null, frequency?: string | null): DataStatus {
  if (s === "stale") return "stale";
  if (s !== "ok") return "missing";
  if (source === "manual" || source === "statement") return "manual";
  if (source === "eodhd" || frequency === "daily") return "nav";
  return "live";
}
