"use client";

import clsx from "clsx";
import Link from "next/link";
import { useMemo } from "react";
import { Autres } from "@/components/tax/profile/StepAutres";
import { Deductions } from "@/components/tax/profile/StepDeductions";
import { Immobilier } from "@/components/tax/profile/StepImmobilier";
import { Placements } from "@/components/tax/profile/StepPlacements";
import { Revenus } from "@/components/tax/profile/StepRevenus";
import { Situation } from "@/components/tax/profile/StepSituation";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { sendJson } from "@/lib/api";
import { formatTime } from "@/lib/format";
import { msg } from "@/lib/i18n/tax";
import { STEPS, completeness, type TaxProfile, type WizardStep } from "@/lib/tax/profile";

// Profil fiscal — assistant pas à pas, enregistrement automatique (chiffré).
// Un champ vide = « non renseigné » (jamais 0). Les valeurs reprises d'autres modules sont signalées.


export default function TaxProfileWizard({ t, year, step: stepParam, onStep }: { t: TaxSheet; year: number; step: string | null; onStep: (s: string) => void }) {
  const p = t.profile!;
  const confirm = useConfirm();
  const step = (STEPS.find((s) => s.key === stepParam)?.key ?? "situation") as WizardStep;
  const comp = useMemo(() => completeness(p), [p]);
  const up = (fn: (d: TaxProfile) => void) => { const d: TaxProfile = JSON.parse(JSON.stringify(p)); fn(d); t.setProfile(d); };
  const idx = STEPS.findIndex((s) => s.key === step);
  const missingIn = (s: WizardStep) => comp.missing.filter((m) => m.step === s).length;

  async function deleteProfile() {
    if (!(await confirm({ title: `Supprimer le profil fiscal ${year} ?`, message: "Le profil et l'historique des calculs de cette année seront effacés définitivement.", confirmLabel: "Supprimer", danger: true }))) return;
    await sendJson(`/api/tax/profile?annee=${year}`, "DELETE");
    window.location.reload();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-small text-muted">{msg("tax.taxProfileWizard.profil_complet_a")}<strong className="text-ink">{comp.pct} %</strong>. Enregistrement automatique {t.save.state === "saving" ? "en cours…" : t.save.state === "saved" && t.save.at ? <><span key={t.save.at.getTime()} className="check-pop text-positive" aria-hidden="true">✓</span> {`à ${formatTime(t.save.at)}`}</> : t.save.state === "error" ? <span className="text-negative">impossible : {t.save.error}</span> : t.save.state === "nokey" ? <span className="text-warning">{msg("tax.taxProfileWizard.desactive_chiffrement_non_configure")}</span> : "dès la première modification"}.</p>
      </div>
      <nav aria-label={msg("tax.taxProfileWizard.etapes_du_profil_fiscal")} className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto">
        <ol className="flex gap-1 min-w-max">
          {STEPS.map((s, i) => (
            <li key={s.key}>
              <button onClick={() => onStep(s.key)} aria-current={s.key === step ? "step" : undefined}
                className={clsx("flex items-center gap-1.5 text-small px-3 py-1.5 rounded-md border", s.key === step ? "border-ink bg-ink text-surface" : "border-line text-muted hover:text-ink bg-surface")}>
                <span aria-hidden className={clsx("w-5 h-5 rounded-full text-caption grid place-items-center", s.key === step ? "bg-white text-ink" : missingIn(s.key) ? "bg-warning-soft text-warning" : "bg-positive-soft text-positive")}>{missingIn(s.key) ? i + 1 : "✓"}</span>
                {s.label}{missingIn(s.key) > 0 && <span className="sr-only"> ({missingIn(s.key)} information(s) manquante(s))</span>}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {step === "situation" && <Situation p={p} up={up} />}
      {step === "revenus" && <Revenus p={p} up={up} t={t} year={year} />}
      {step === "immobilier" && <Immobilier p={p} up={up} t={t} />}
      {step === "placements" && <Placements p={p} up={up} t={t} />}
      {step === "deductions" && <Deductions p={p} up={up} t={t} />}
      {step === "autres" && <Autres p={p} up={up} t={t} onDelete={deleteProfile} />}

      <div className="flex justify-between gap-2">
        <Button variant="ghost" disabled={idx === 0} onClick={() => onStep(STEPS[idx - 1].key)}>{msg("tax.taxProfileWizard.etape_precedente")}</Button>
        {idx < STEPS.length - 1 ? <Button variant="primary" onClick={() => onStep(STEPS[idx + 1].key)}>{msg("tax.taxProfileWizard.etape_suivante")}</Button>
          : <Link href={`/patrimoine/fiscalite?annee=${year}`} className="inline-flex items-center rounded-lg bg-ink text-surface text-sm font-medium px-4 py-2">{msg("tax.taxProfileWizard.voir_la_synthese")}</Link>}
      </div>
    </div>
  );
}


