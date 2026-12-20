"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLinkedValues } from "@/components/wealth/EstateClient";
import { EstateAsset, KIND_LABEL, OWNERSHIP_LABEL, assetValue, ownedShare, beneficiaryIssues } from "@/lib/finance/estate";
import { formatDateLong, formatEur } from "@/lib/format";
import { msg } from "@/lib/i18n/wealth";

const eur = (v: number) => formatEur(v, 0);

export default function FamilyFile() {
  const { snapshot, linked } = useLinkedValues();
  const [assets, setAssets] = useState<EstateAsset[] | null>(null);
  const [withValues, setWithValues] = useState(false); // montants exclus par défaut : à inclure explicitement
  const [error, setError] = useState(false);
  useEffect(() => { fetch("/api/estate").then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => setAssets(j.assets)).catch(() => setError(true)); }, []);
  const groups = useMemo(() => Object.keys(KIND_LABEL).map((k) => ({ kind: k, items: (assets ?? []).filter((a) => a.kind === k) })).filter((g) => g.items.length), [assets]);
  const today = formatDateLong(new Date());

  return (
    <main className="mx-auto max-w-3xl bg-surface px-4 py-6 text-ink print:max-w-none print:px-0 print:py-0">
      <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/patrimoine/succession" className="text-sm text-accent-strong underline">{msg("wealth.familyFile.retour")}</Link>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={withValues} onChange={(e) => setWithValues(e.target.checked)} />{msg("wealth.familyFile.inclure_les_montants")}</label>
        <button type="button" onClick={() => window.print()} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white">{msg("wealth.familyFile.imprimer_enregistrer_en_pdf")}</button>
        <p className="text-small text-muted">Ce document contient des informations personnelles. Conservez le PDF en lieu sûr ; ne l'envoyez pas par e-mail non chiffré.</p>
      </div>

      <header className="border-b border-ink pb-3">
        <h1 className="text-h1">{msg("wealth.familyFile.dossier_familial")}</h1>
        <p className="text-small text-muted">Établi le {today}. Inventaire d'organisation : il ne remplace ni un testament ni un acte notarié.</p>
      </header>

      <p className="mt-4 rounded border border-gray-300 p-3 text-sm">
        {msg("wealth.familyFile.les_regles_de_succession")}
      </p>

      {error && <p className="mt-6 text-negative">{msg("wealth.familyFile.impossible_de_charger_l")}</p>}
      {!error && (assets === null || snapshot.loading) && <p className="mt-6 text-muted">{msg("wealth.familyFile.chargement")}</p>}
      {assets && !snapshot.loading && assets.length === 0 && <p className="mt-6">{msg("wealth.familyFile.aucun_element_dans_l")}</p>}

      {assets && !snapshot.loading && groups.map((g) => (
        <section key={g.kind} className="mt-6 break-inside-avoid-page">
          <h2 className="border-b border-gray-300 pb-1 text-lg font-semibold">{KIND_LABEL[g.kind]}</h2>
          {g.items.map((a) => {
            const share = ownedShare(a, assetValue(a, linked));
            return (
              <article key={a.id} className="mt-3 break-inside-avoid text-sm">
                <h3 className="font-semibold">{a.label}{a.institution ? ` — ${a.institution}` : ""}</h3>
                <dl className="mt-1 grid grid-cols-[10rem_minmax(0,1fr)] gap-x-3 gap-y-0.5">
                  {a.kind !== "instruction" && <><dt className="text-muted">{msg("wealth.familyFile.propriete")}</dt><dd>{OWNERSHIP_LABEL[a.ownershipType]}{a.ownershipType === "joint" ? ` (${a.ownershipPct} %)` : ""}{a.coOwners ? ` — avec ${a.coOwners}` : ""}</dd></>}
                  {withValues && a.kind !== "instruction" && <><dt className="text-muted">{msg("wealth.familyFile.quote_part_estimee")}</dt><dd>{share != null ? `${eur(share)} (au ${today}, indicatif)` : "non chiffrée"}</dd></>}
                  {a.beneficiaries.length > 0 && <><dt className="text-muted">{msg("wealth.familyFile.beneficiaires")}</dt><dd>{a.beneficiaries.map((b) => `${b.name}${b.relation ? ` (${b.relation})` : ""}${b.sharePct != null ? ` ${b.sharePct} %` : ""}${b.rank > 1 ? `, rang ${b.rank}` : ""}`).join(" ; ")}</dd></>}
                  {a.contact && <><dt className="text-muted">{msg("wealth.estateClient.contact")}</dt><dd className="break-words">{a.contact}</dd></>}
                  {a.documentLocation && <><dt className="text-muted">{msg("wealth.familyFile.documents")}</dt><dd className="break-words">{a.documentLocation}</dd></>}
                  {a.notes && <><dt className="text-muted">{msg("wealth.estateClient.notes")}</dt><dd className="whitespace-pre-wrap break-words">{a.notes}</dd></>}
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
