"use client";
import { usePathname } from "next/navigation";
import { formatDate } from "@/lib/format";
import { useRateIssues } from "@/lib/hooks/useRates";

// Note discrète quand un taux de change n'a pas pu être obtenu en direct — sur toutes les pages dont les montants
// passent par rateOf (directement ou via useWealthSnapshot) : vue d'ensemble, saisie (solde attendu, investi du mois),
// patrimoine, investissements, fiscalité, plan (flux, analyse, objectifs, projection), profil fiscal.
const WITH_FX = [/^\/dashboard/, /^\/input(?!\/historique)/, /^\/patrimoine(?!\/dettes)/, /^\/plan/, /^\/parametres\/profil-fiscal/];
export const needsFxNotice = (path: string) => WITH_FX.some((r) => r.test(path));
export default function RatesNotice() {
  const issues = useRateIssues();
  const path = usePathname() ?? "";
  if (issues.length === 0 || !needsFxNotice(path)) return null;
  const cached = issues.filter((i) => i.status === "cached");
  const missing = issues.filter((i) => i.status === "missing");
  const fmt = (d: string | null) => (d ? formatDate(d) : "date inconnue");
  return (
    <div role="status" className="rates-note">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-1.5 space-y-0.5">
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
