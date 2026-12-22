"use client";
// Plans d'entreprise (références pour les lots reçus de l'employeur) — dans Investissements › Transactions.
import { useState } from "react";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import InfoTip from "@/components/ui/InfoTip";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/format";
import type { EmployerPlan } from "@/lib/hooks/usePreferences";
import { msg } from "@/lib/i18n/investments";

const fmtDate = (d: string) => formatDate(d.length === 10 ? d + "T12:00:00" : d);
const emptyPlan = (): EmployerPlan => ({ id: `p${Date.now().toString(36)}`, name: "", employer: "" });

export default function PlansEditor({ plans, onSave }: { plans: EmployerPlan[]; onSave: (p: EmployerPlan[]) => void }) {
  const [draft, setDraft] = useState<EmployerPlan | null>(null);
  const toast = useToast();
  const confirm = useConfirm();
  const save = () => {
    if (!draft || !draft.name.trim()) return;
    const clean: EmployerPlan = Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== "" && v != null)) as EmployerPlan;
    onSave(plans.some((p) => p.id === draft.id) ? plans.map((p) => (p.id === draft.id ? clean : p)) : [...plans, clean]);
    setDraft(null); toast("Plan enregistré.");
  };
  return (
    <section aria-labelledby="h-plans">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="h-plans" className="text-h2 text-ink">{msg("investments.employerEquityPanel.plans_d_entreprise")}<InfoTip text={msg("investments.employerEquityPanel.references_de_vos_plans")} /></h2>
        {!draft && <Button variant="ghost" onClick={() => setDraft(emptyPlan())}>{msg("investments.employerEquityPanel.ajouter_un_plan")}</Button>}
      </div>
      {plans.length === 0 && !draft && <p className="text-small text-muted mt-2">{msg("investments.employerEquityPanel.aucun_plan_enregistre")}</p>}
      <ul className="mt-3 divide-y divide-line border-y border-line empty:hidden">
        {plans.map((p) => (
          <li key={p.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-small">
            <div className="min-w-0">
              <p className="font-medium text-ink">{p.name}{p.employer ? ` · ${p.employer}` : ""}</p>
              <p className="text-caption text-muted">{[p.administrator && `Administrateur : ${p.administrator}`, p.nextWindow && `Prochaine fenêtre : ${fmtDate(p.nextWindow)}`, p.matchingRatioPct != null && `Matching ${p.matchingRatioPct} %`].filter(Boolean).join(" · ") || "—"}</p>
              {p.notes && <p className="text-caption text-muted mt-0.5 break-words">{p.notes}</p>}
            </div>
            <span className="flex gap-1">
              <Button variant="ghost" onClick={() => setDraft({ ...p })}>{msg("investments.debtsClient.modifier")}</Button>
              <Button variant="ghost" onClick={async () => { if (await confirm({ title: `Supprimer le plan « ${p.name} » ?`, confirmLabel: "Supprimer", danger: true })) onSave(plans.filter((x) => x.id !== p.id)); }}>{msg("investments.debtsClient.supprimer")}</Button>
            </span>
          </li>
        ))}
      </ul>
      {draft && (
        <div className="card p-4 mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.nom_du_plan")}</span><input className={inputClass} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.employeur")}</span><input className={inputClass} value={draft.employer} onChange={(e) => setDraft({ ...draft, employer: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.administrateur_du_plan")}</span><input className={inputClass} value={draft.administrator ?? ""} placeholder={msg("investments.employerEquityPanel.ex_gestionnaire_du_plan")} onChange={(e) => setDraft({ ...draft, administrator: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.contact_service_telephone_adresse")}</span><input className={inputClass} value={draft.contact ?? ""} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.prochaine_fenetre_de_souscription")}</span><input type="date" className={inputClass} value={draft.nextWindow ?? ""} onChange={(e) => setDraft({ ...draft, nextWindow: e.target.value || undefined })} /></label>
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.matching_annonce")}</span><input inputMode="decimal" className={inputClass} value={draft.matchingRatioPct ?? ""} onChange={(e) => setDraft({ ...draft, matchingRatioPct: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
          <label className="block sm:col-span-2"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.regles_de_vesting_et")}</span><textarea rows={2} className={inputClass} value={draft.notes ?? ""} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>
          <p className="text-small text-muted">{msg("investments.employerEquityPanel.jamais_d_identifiant_de")}</p>
          <div className="sm:col-span-2 flex gap-2"><Button variant="primary" onClick={save} disabled={!draft.name.trim()}>{msg("investments.estateClient.enregistrer")}</Button><Button onClick={() => setDraft(null)}>{msg("investments.debtsClient.annuler")}</Button></div>
        </div>
      )}
    </section>
  );
}
