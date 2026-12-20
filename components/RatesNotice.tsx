"use client";
import { useRateIssues } from "@/lib/useRates";

// Bandeau visible dès qu'un taux de change n'a pas pu être obtenu en direct.
export default function RatesNotice() {
  const issues = useRateIssues();
  if (issues.length === 0) return null;
  const cached = issues.filter((i) => i.status === "cached");
  const missing = issues.filter((i) => i.status === "missing");
  const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString("fr-FR") : "date inconnue");
  return (
    <div role="status" className="bg-[#FBF6EC] border-b border-[#E9DCC0] text-sm text-[#6B5426]">
      <div className="max-w-6xl mx-auto px-4 py-2 space-y-0.5">
        {cached.length > 0 && (
          <p>
            Taux de change du jour indisponible — dernier taux connu utilisé :{" "}
            {cached.map((i) => `${i.currency} ${i.rate.toFixed(4)} (${fmt(i.date)})`).join(", ")}.
          </p>
        )}
        {missing.length > 0 && (
          <p>
            <strong>Taux indisponible pour {missing.map((i) => i.currency).join(", ")}</strong> : les montants dans
            {missing.length > 1 ? " ces devises" : " cette devise"} ne sont pas comptés dans les totaux tant que le taux n'est pas disponible.
          </p>
        )}
      </div>
    </div>
  );
}
