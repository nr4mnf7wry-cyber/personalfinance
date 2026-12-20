"use client";
import { formatDate } from "@/lib/format";
import { useRateIssues } from "@/lib/hooks/useRates";

// Bandeau visible dès qu'un taux de change n'a pas pu être obtenu en direct.
export default function RatesNotice() {
  const issues = useRateIssues();
  if (issues.length === 0) return null;
  const cached = issues.filter((i) => i.status === "cached");
  const missing = issues.filter((i) => i.status === "missing");
  const fmt = (d: string | null) => (d ? formatDate(d) : "date inconnue");
  return (
    <div role="status" className="bg-warning-soft border-b border-warning-line text-sm text-warning">
      <div className="max-w-6xl mx-auto px-4 py-1.5 space-y-0.5 text-xs sm:text-sm">
        {cached.length > 0 && (
          <p>
            Taux du jour indisponible — dernier taux connu :{" "}
            {cached.map((i) => `${i.currency} ${i.rate.toFixed(4)} (${fmt(i.date)})`).join(", ")}.
          </p>
        )}
        {missing.length > 0 && (
          <p>
            <strong>Taux {missing.map((i) => i.currency).join(", ")} indisponible</strong> — montants dans {missing.length > 1 ? "ces devises" : "cette devise"} exclus des totaux.
          </p>
        )}
      </div>
    </div>
  );
}
