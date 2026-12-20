"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLinkedValues } from "@/components/EstateClient";
import { EstateAsset, KIND_LABEL, OWNERSHIP_LABEL, assetValue, ownedShare, beneficiaryIssues } from "@/lib/estate";

const eur = (v: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

export default function FamilyFile() {
  const { snapshot, linked } = useLinkedValues();
  const [assets, setAssets] = useState<EstateAsset[] | null>(null);
  const [withValues, setWithValues] = useState(false); // montants exclus par défaut : à inclure explicitement
  const [error, setError] = useState(false);
  useEffect(() => { fetch("/api/estate").then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => setAssets(j.assets)).catch(() => setError(true)); }, []);
  const groups = useMemo(() => Object.keys(KIND_LABEL).map((k) => ({ kind: k, items: (assets ?? []).filter((a) => a.kind === k) })).filter((g) => g.items.length), [assets]);
  const today = new Date().toLocaleDateString("fr-BE", { day: "numeric", month: "long", year: "numeric" });

  return (
    <main className="mx-auto max-w-3xl bg-white px-4 py-6 text-ink print:max-w-none print:px-0 print:py-0">
      <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/patrimoine/succession" className="text-sm text-accent-strong underline">← Retour</Link>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={withValues} onChange={(e) => setWithValues(e.target.checked)} /> Inclure les montants</label>
        <button type="button" onClick={() => window.print()} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white">Imprimer / Enregistrer en PDF</button>
        <p className="w-full text-xs text-muted">Ce document contient des informations personnelles. Conservez le PDF en lieu sûr ; ne l'envoyez pas par e-mail non chiffré.</p>
      </div>

      <header className="border-b border-ink pb-3">
        <h1 className="font-display text-2xl">Dossier familial</h1>
        <p className="text-sm text-muted">Établi le {today}. Inventaire d'organisation : il ne remplace ni un testament ni un acte notarié.</p>
      </header>

      <p className="mt-4 rounded border border-gray-300 p-3 text-sm">
        Les règles de succession et les droits de succession dépendent de la Région du dernier domicile (Flandre, Bruxelles-Capitale, Wallonie).
        Ce dossier ne calcule aucun droit. Prenez contact avec un notaire. Il ne contient volontairement aucun mot de passe, code ni numéro de compte.
      </p>

      {error && <p className="mt-6 text-negative">Impossible de charger l'inventaire.</p>}
      {!error && (assets === null || snapshot.loading) && <p className="mt-6 text-muted">Chargement…</p>}
      {assets && !snapshot.loading && assets.length === 0 && <p className="mt-6">Aucun élément dans l'inventaire.</p>}

      {assets && !snapshot.loading && groups.map((g) => (
        <section key={g.kind} className="mt-6 break-inside-avoid-page">
          <h2 className="border-b border-gray-300 pb-1 text-lg font-semibold">{KIND_LABEL[g.kind]}</h2>
          {g.items.map((a) => {
            const share = ownedShare(a, assetValue(a, linked));
            return (
              <article key={a.id} className="mt-3 break-inside-avoid text-sm">
                <h3 className="font-semibold">{a.label}{a.institution ? ` — ${a.institution}` : ""}</h3>
                <dl className="mt-1 grid grid-cols-[10rem_minmax(0,1fr)] gap-x-3 gap-y-0.5">
                  {a.kind !== "instruction" && <><dt className="text-muted">Propriété</dt><dd>{OWNERSHIP_LABEL[a.ownershipType]}{a.ownershipType === "joint" ? ` (${a.ownershipPct} %)` : ""}{a.coOwners ? ` — avec ${a.coOwners}` : ""}</dd></>}
                  {withValues && a.kind !== "instruction" && <><dt className="text-muted">Quote-part estimée</dt><dd>{share != null ? `${eur(share)} (au ${today}, indicatif)` : "non chiffrée"}</dd></>}
                  {a.beneficiaries.length > 0 && <><dt className="text-muted">Bénéficiaires</dt><dd>{a.beneficiaries.map((b) => `${b.name}${b.relation ? ` (${b.relation})` : ""}${b.sharePct != null ? ` ${b.sharePct} %` : ""}${b.rank > 1 ? `, rang ${b.rank}` : ""}`).join(" ; ")}</dd></>}
                  {a.contact && <><dt className="text-muted">Contact</dt><dd className="break-words">{a.contact}</dd></>}
                  {a.documentLocation && <><dt className="text-muted">Documents</dt><dd className="break-words">{a.documentLocation}</dd></>}
                  {a.notes && <><dt className="text-muted">Notes</dt><dd className="whitespace-pre-wrap break-words">{a.notes}</dd></>}
                </dl>
                {beneficiaryIssues(a).map((i) => <p key={i} className="mt-1 text-xs">⚠ {i}</p>)}
              </article>
            );
          })}
        </section>
      ))}
    </main>
  );
}
