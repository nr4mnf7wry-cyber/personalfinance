"use client";
import { useSession } from "next-auth/react";
import { useValuationBasis, setValuationBasis } from "@/lib/useValuationBasis";

export default function GeneralSettings() {
  const { data } = useSession();
  const basis = useValuationBasis();
  return (
    <div className="space-y-8 max-w-2xl">
      <section className="card p-5">
        <h2 className="font-semibold">Compte</h2>
        <p className="text-sm text-muted mt-1">{data?.user?.email ?? "—"}</p>
      </section>
      <section className="card p-5">
        <h2 className="font-semibold">Valorisation du patrimoine</h2>
        <p className="text-sm text-muted mt-1">Base utilisée pour le patrimoine net sur toutes les pages. Les deux valeurs restent visibles dans Patrimoine.</p>
        <fieldset className="mt-4 space-y-3">
          <legend className="sr-only">Base de valorisation</legend>
          {([["cost", "Prix d'acquisition", "Ce que vous avez payé (frais compris) + la valeur à la réception des actions offertes par votre employeur. Stable, ne dépend pas des cours."],
             ["market", "Valeur de marché", "Quantité × dernier cours. Reflète la valeur actuelle, varie chaque jour."]] as const).map(([v, l, d]) => (
            <label key={v} className="flex items-start gap-3 cursor-pointer">
              <input type="radio" name="basis" checked={basis === v} onChange={() => setValuationBasis(v)} className="mt-1 w-4 h-4 accent-[var(--accent)]" />
              <span><span className="text-sm font-medium text-ink">{l}</span><span className="block text-sm text-muted">{d}</span></span>
            </label>
          ))}
        </fieldset>
        <p className="text-xs text-muted mt-3">Ce choix est enregistré sur cet appareil.</p>
      </section>
    </div>
  );
}
