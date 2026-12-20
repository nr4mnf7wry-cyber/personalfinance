import { Money } from "@/components/BlurToggle";

// Indicateur principal d'une page (un seul par page) et indicateurs secondaires,
// volontairement plus discrets : la hiérarchie passe par la typographie, pas par des cartes.
export function PrimaryKpi({ label, value, note, isPct }: { label: string; value: number | null; note?: React.ReactNode; isPct?: boolean }) {
  return (
    <div>
      <p className="text-sm text-muted">{label}</p>
      <p className="text-3xl sm:text-kpi text-ink tabular-nums mt-1">
        {value == null ? "—" : isPct ? `${value.toFixed(1)} %` : <Money value={value} />}
      </p>
      {note && <p className="text-xs text-muted mt-1">{note}</p>}
    </div>
  );
}

export function KpiRow({ items }: { items: { label: string; value: number | null; isPct?: boolean; note?: React.ReactNode; tone?: "positive" | "negative" }[] }) {
  return (
    <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 border-t border-line pt-4 mt-5">
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-xs text-muted">{i.label}</dt>
          <dd className={`text-base font-semibold tabular-nums mt-0.5 ${i.tone === "negative" ? "text-negative" : i.tone === "positive" ? "text-positive" : "text-ink"}`}>
            {i.value == null ? "—" : i.isPct ? `${i.value.toFixed(1)} %` : <Money value={i.value} />}
          </dd>
          {i.note && <p className="text-xs text-muted mt-0.5">{i.note}</p>}
        </div>
      ))}
    </dl>
  );
}
