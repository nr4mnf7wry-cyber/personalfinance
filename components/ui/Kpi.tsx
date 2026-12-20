import { Money } from "@/components/BlurToggle";
import StatusBadge, { type DataStatus } from "@/components/ui/StatusBadge";
import { formatPct } from "@/lib/format";

export type KpiChange = {
  abs: number | null;         // variation en euros
  pct: number | null;         // variation en %, déjà multipliée par 100
  label: string;              // période de comparaison : « depuis fin octobre »
  unavailable?: string;       // raison si la comparaison n'est pas calculable
};

// Variation : seule partie colorée d'un indicateur. Le signe et le texte portent le sens
// (pas seulement la couleur). Le pourcentage reste visible en mode confidentialité.
export function ChangeLine({ change }: { change: KpiChange }) {
  if (change.abs == null) {
    return <p className="text-small text-muted mt-1">Variation {change.label} : non disponible{change.unavailable ? ` (${change.unavailable})` : ""}</p>;
  }
  const up = change.abs > 0, flat = Math.abs(change.abs) < 0.5;
  const tone = flat ? "text-muted" : up ? "text-positive" : "text-negative";
  return (
    <p className="text-small mt-1 tabular-nums">
      <span className={tone}>
        <span aria-hidden="true">{flat ? "→" : up ? "↑" : "↓"} </span>
        <span className="sr-only">{flat ? "Stable" : up ? "Hausse de" : "Baisse de"} </span>
        {flat ? "" : up ? "+" : "−"}<Money value={Math.abs(change.abs)} digits={0} />
        {change.pct != null && <> · {formatPct(change.pct, 1, true)}</>}
      </span>
      <span className="text-muted"> {change.label}</span>
    </p>
  );
}

// Indicateur principal d'une page (un seul par page) : grande valeur calme, sans couleur ;
// la variation et le statut de la donnée en dessous.
export function PrimaryKpi({ label, value, note, isPct, change, status }: {
  label: string; value: number | null; note?: React.ReactNode; isPct?: boolean;
  change?: KpiChange; status?: { status: DataStatus; date?: string | Date | null };
}) {
  return (
    <div>
      <p className="text-small text-muted flex items-center gap-2 flex-wrap">{label}{status && <StatusBadge status={status.status} date={status.date} />}</p>
      <p className="text-3xl sm:text-display text-ink tabular-nums mt-1">
        {value == null ? <span className="text-muted">Non disponible</span> : isPct ? formatPct(value) : <Money value={value} />}
      </p>
      {change && <ChangeLine change={change} />}
      {note && <p className="text-caption text-muted mt-1">{note}</p>}
    </div>
  );
}

export function KpiRow({ items }: { items: { label: string; value: number | null; isPct?: boolean; note?: React.ReactNode; tone?: "positive" | "negative" }[] }) {
  return (
    <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 border-t border-line pt-4 mt-5">
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-caption text-muted">{i.label}</dt>
          <dd className={`text-base font-semibold tabular-nums mt-0.5 ${i.tone === "negative" ? "text-negative" : i.tone === "positive" ? "text-positive" : "text-ink"}`}>
            {i.value == null ? <span className="text-muted font-normal">—<span className="sr-only">non disponible</span></span> : i.isPct ? formatPct(i.value) : <Money value={i.value} />}
          </dd>
          {i.note && <p className="text-caption text-muted mt-0.5">{i.note}</p>}
        </div>
      ))}
    </dl>
  );
}
