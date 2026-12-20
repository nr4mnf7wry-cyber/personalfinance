"use client";

import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import { msg } from "@/lib/i18n/investments";
import { VIZ, EMPLOYER } from "@/lib/theme";

// Répartition de la valeur : votre argent · apport de l'employeur · revenus réinvestis · gain ou perte de marché.
// La couleur ne porte pas seule le sens : chaque part est nommée et chiffrée dans la légende.
export default function SplitBar({ own, employer, reinvested, gain, marketValue, title = "D'où vient cette valeur ?" }: {
  own: number; employer: number; reinvested: number; gain: number | null; marketValue: number | null; title?: string;
}) {
  const parts = [
    { key: "own", label: msg("investments.positionsPanel.votre_argent"), value: own, color: VIZ[0], tip: "Ce que vous avez réellement payé : achats (y compris via le plan) et leurs frais." },
    { key: "employer", label: msg("investments.splitBar.apport_de_l_employeur"), value: employer, color: EMPLOYER, tip: "Valeur, le jour de leur réception, des actions offertes (matching, gratuites, RSU acquises) + la décote obtenue sur vos achats via le plan." },
    { key: "reinvested", label: msg("investments.splitBar.dividendes_reinvestis"), value: reinvested, color: VIZ[2], tip: "Dividendes réinvestis automatiquement en actions." },
    { key: "gain", label: gain != null && gain < 0 ? "Perte de marché" : "Gain de marché", value: gain ?? 0, color: VIZ[1], tip: "Variation du cours depuis l'acquisition : valeur actuelle − (votre argent + apport de l'employeur + dividendes réinvestis)." },
  ].filter((p) => p.key === "own" || Math.abs(p.value) > 0.005 || (p.key === "gain" && gain != null));
  const positive = parts.filter((p) => p.value > 0);
  const total = positive.reduce((s, p) => s + p.value, 0);
  if (total <= 0) return null;
  return (
    <figure className="min-w-0">
      <figcaption className="text-caption text-muted mb-1.5">{title}</figcaption>
      <div className="h-2.5 rounded-full overflow-hidden flex bg-gray-100" aria-hidden="true">
        {positive.map((p) => <div key={p.key} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />)}
      </div>
      <dl className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1.5">
        {parts.map((p) => (
          <div key={p.key} className="min-w-0">
            <dt className="text-caption text-muted flex items-center gap-1.5"><span aria-hidden="true" className="w-2 h-2 rounded-sm shrink-0" style={{ background: p.value > 0 ? p.color : "transparent", border: p.value > 0 ? undefined : `1px solid ${p.color}` }} />{p.label}<InfoTip text={p.tip} /></dt>
            <dd className={`text-small font-medium tabular-nums ${p.key === "gain" && p.value < 0 ? "text-negative" : "text-ink"}`}>
              {p.key === "gain" && gain == null ? <span className="text-muted font-normal">{msg("investments.splitBar.non_calculable")}</span> : <>{p.key === "gain" && p.value > 0 ? "+" : p.value < 0 ? "−" : ""}<Amount value={Math.abs(p.value)} digits={0} /></>}
            </dd>
          </div>
        ))}
      </dl>
      {marketValue == null && <p className="text-caption text-muted mt-1">{msg("investments.splitBar.valeur_de_marche_incomplete")}</p>}
    </figure>
  );
}
