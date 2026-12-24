"use client";
import { useSession } from "next-auth/react";
import { Note } from "@/components/help/Help";
import { useReduceMotion } from "@/lib/hooks/useReduceMotion";
import { useValuationBasis, setValuationBasis } from "@/lib/hooks/useValuationBasis";
import { msg } from "@/lib/i18n/settings";

export default function GeneralSettings() {
  const { data } = useSession();
  const basis = useValuationBasis();
  return (
    <div className="max-w-3xl border-b border-line">
      <section className="form-section">
        <div className="form-section-head"><h2 className="text-sm font-semibold text-ink">{msg("settings.accountsClient.compte")}</h2></div>
        <p className="text-sm text-ink">{data?.user?.email ?? "—"}</p>
      </section>
      <MotionSetting />
      <section className="form-section">
        <div className="form-section-head"><h2 className="text-sm font-semibold text-ink">{msg("settings.generalSettings.valorisation_du_patrimoine")}</h2></div>
        <div>
        <Note>{msg("settings.generalSettings.base_utilisee_pour_le")}</Note>
        <fieldset className="mt-4 space-y-3">
          <legend className="sr-only">{msg("settings.valuationSwitch.base_de_valorisation")}</legend>
          {([["cost", "Prix d'acquisition", "Ce que vous avez payé (frais compris) + la valeur à la réception des actions offertes par votre employeur. Stable, ne dépend pas des cours."],
             ["market", "Valeur de marché", "Quantité × dernier cours. Reflète la valeur actuelle, varie chaque jour."]] as const).map(([v, l, d]) => (
            <label key={v} className="flex items-start gap-3 cursor-pointer">
              <input type="radio" name="basis" checked={basis === v} onChange={() => setValuationBasis(v)} className="mt-1 w-4 h-4 accent-[var(--accent)]" />
              <span><span className="text-sm font-medium text-ink">{l}</span><span className="block text-sm text-muted">{d}</span></span>
            </label>
          ))}
        </fieldset>
        <p className="text-xs text-muted mt-3">{msg("settings.generalSettings.ce_choix_est_enregistre")}</p>
        </div>
      </section>
    </div>
  );
}

function MotionSetting() {
  const [on, set] = useReduceMotion();
  return (
    <section className="form-section">
      <div className="form-section-head"><h2 className="text-sm font-semibold text-ink" id="motion-h">Animations</h2></div>
      <label className="flex items-center gap-3 text-sm text-ink">
        <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="w-4 h-4" aria-describedby="motion-h" />
        {msg("settings.generalSettings.reduire_les_animations")}
      </label>
    </section>
  );
}
