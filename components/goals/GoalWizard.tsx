"use client";
// Assistant en 3 étapes : type → montant et date → financement. Le plan s'affiche dès la 2e étape.
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { PlanOptions, FeasBadge, FUNDING_LABEL, TypeIcon, TYPE_HINT, TYPE_LABEL, fmtMonth } from "@/components/goals/GoalBits";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { fieldBase } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { errorOf, sendJson } from "@/lib/api";
import { resolveGoal, type GoalRow } from "@/lib/goals/current";
import { planGoal, type GoalType } from "@/lib/goals/plan";
import { useGoalsData } from "@/lib/hooks/useGoalsData";

const field = `${fieldBase} w-full px-3 py-2 mt-1`;
type Draft = { type: GoalType; name: string; targetMode: "fixed" | "calculated"; targetAmount: number | null; reserveMonths: number | null; targetDate: string; period: string;
  fundingSource: string; monthlyPlanned: number | null; priority: number; expectedReturnPct: number | null; linkedCategory: string; debtId: string; lines: { name: string; budget: number | null }[] };

export function draftRow(x: Draft): GoalRow {
  return { id: "draft", name: x.name || "Nouvel objectif", type: x.type, targetMode: x.targetMode, targetAmount: x.targetAmount ?? 0, targetDate: x.targetDate ? `${x.targetDate}-01` : null,
    reserveMonths: x.reserveMonths, period: x.period || null, priority: x.priority, fundingSource: x.fundingSource || null, currentMode: "auto", currentAmount: null,
    monthlyPlanned: x.monthlyPlanned, expectedReturnPct: x.expectedReturnPct, status: "preparation", linkedCategory: x.linkedCategory || null, debtId: x.debtId || null,
    archived: false, closingSummary: null, closedAt: null, createdAt: "", lines: [], contributions: [] };
}

export default function GoalWizard() {
  const q = useSearchParams() ?? new URLSearchParams(); const router = useRouter(); const toast = useToast();
  const d = useGoalsData();
  const [step, setStep] = useState(q.get("type") ? 1 : 0);
  const [busy, setBusy] = useState(false);
  const [x, setX] = useState<Draft>({ type: (q.get("type") as GoalType) ?? "project", name: q.get("nom") ?? "", targetMode: "fixed", targetAmount: null, reserveMonths: 3, targetDate: "",
    period: "", fundingSource: "reste-libre", monthlyPlanned: null, priority: 3, expectedReturnPct: 4, linkedCategory: q.get("categorie") ?? "", debtId: "", lines: [] });
  const set = (p: Partial<Draft>) => setX((o) => ({ ...o, ...p }));
  const row = useMemo(() => draftRow(x), [x]);
  const r = useMemo(() => resolveGoal(row, d.sources), [row, d.sources]);
  const plan = useMemo(() => planGoal(r.input, d.capacity.value), [r.input, d.capacity.value]);
  if (d.loading) return <PageSkeleton rows={3} />;
  const fixedOK = x.targetMode === "calculated" || (x.targetAmount != null && x.targetAmount > 0);
  const cats = (d.snapshot.categories as any[]).filter((c) => c.group !== "revenus");

  async function create() {
    setBusy(true);
    const body = { name: x.name.trim(), type: x.type, targetMode: x.targetMode, targetAmount: x.targetMode === "fixed" ? x.targetAmount : (r.input.target ?? 0),
      reserveMonths: x.type === "reserve" ? x.reserveMonths : null, targetDate: x.targetDate ? `${x.targetDate}-01` : null, period: x.period || null, priority: x.priority,
      fundingSource: x.fundingSource || null, monthlyPlanned: x.monthlyPlanned, expectedReturnPct: x.type === "wealth" ? x.expectedReturnPct : null,
      linkedCategory: x.type === "project" ? x.linkedCategory || null : null, debtId: x.type === "debt" ? x.debtId || null : null, status: "funding",
      lines: x.lines.filter((l) => l.name.trim()) };
    const res = await sendJson("/api/goals", "POST", body).catch(() => null);
    setBusy(false);
    if (!res?.ok) { toast(await errorOf(res, "Création impossible"), "error"); return; }
    const g = await res.json(); toast("Objectif créé", "success"); router.push(`/plan/objectifs/${g.id}`);
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <PageHeader title="Nouvel objectif" subtitle={`Étape ${step + 1} sur 3`} />
      <ol className="flex gap-2 text-caption" aria-label="Étapes">
        {["Type", "Montant et date", "Financement"].map((s, i) => <li key={s} aria-current={i === step ? "step" : undefined} className={`flex-1 border-t-2 pt-1 ${i <= step ? "border-accent text-ink" : "border-line text-muted"}`}>{s}</li>)}
      </ol>

      {step === 0 && (
        <fieldset className="grid sm:grid-cols-2 gap-3">
          <legend className="sr-only">Type d'objectif</legend>
          {(["project", "reserve", "wealth", "debt"] as GoalType[]).map((t) => (
            <label key={t} className={`card p-4 cursor-pointer flex gap-3 ${x.type === t ? "ring-2 ring-accent" : ""}`}>
              <input type="radio" name="type" className="sr-only" checked={x.type === t} onChange={() => set({ type: t, targetMode: t === "reserve" || t === "debt" ? "calculated" : "fixed", fundingSource: t === "wealth" ? "investissements" : t === "debt" ? "compte" : "reste-libre" })} />
              <TypeIcon type={t} /><span><span className="font-medium block">{TYPE_LABEL[t]}</span><span className="text-small text-muted">{TYPE_HINT[t]}</span></span>
            </label>
          ))}
        </fieldset>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <label className="block text-small"><span className="text-muted">Nom</span><input className={field} value={x.name} onChange={(e) => set({ name: e.target.value })} placeholder={x.type === "project" ? "Mariage" : x.type === "reserve" ? "Fonds d'urgence" : ""} /></label>
          {(x.type === "reserve" || x.type === "debt") && (
            <fieldset className="flex gap-4 text-small"><legend className="text-muted mb-1">Cible</legend>
              <label><input type="radio" checked={x.targetMode === "calculated"} onChange={() => set({ targetMode: "calculated" })} /> Calculée {x.type === "reserve" ? "(mois de charges fixes)" : "(solde de la dette)"}</label>
              <label><input type="radio" checked={x.targetMode === "fixed"} onChange={() => set({ targetMode: "fixed" })} /> Montant fixe</label>
            </fieldset>
          )}
          {x.targetMode === "fixed" && <CurrencyInput label="Montant cible" value={x.targetAmount} onChange={(v) => set({ targetAmount: v })} required />}
          {x.targetMode === "calculated" && x.type === "reserve" && (
            <label className="block text-small"><span className="text-muted">Nombre de mois de charges fixes</span>
              <input type="number" min={1} max={24} step={0.5} className={field} value={x.reserveMonths ?? ""} onChange={(e) => set({ reserveMonths: e.target.value === "" ? null : Number(e.target.value) })} />
              <span className="text-caption text-muted">Charges fixes moyennes : {d.sources.avgFixed == null ? "inconnues (3 mois saisis requis)" : <Amount value={d.sources.avgFixed} digits={0} />}</span></label>
          )}
          {x.type === "debt" && (
            <label className="block text-small"><span className="text-muted">Dette</span>
              <select className={field} value={x.debtId} onChange={(e) => set({ debtId: e.target.value })}><option value="">— Choisir —</option>{d.sources.debts.map((db) => <option key={db.id} value={db.id}>{db.label}</option>)}</select></label>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-small"><span className="text-muted">Date cible (mois)</span><input type="month" className={field} value={x.targetDate} onChange={(e) => set({ targetDate: e.target.value })} /></label>
            <label className="block text-small"><span className="text-muted">ou période (facultatif)</span><input className={field} value={x.period} onChange={(e) => set({ period: e.target.value })} placeholder="Été 2027" /></label>
          </div>
          {x.type === "project" && (
            <div className="space-y-2">
              <p className="text-small text-muted">Sous-budgets (facultatif)</p>
              {x.lines.map((l, i) => (
                <div key={i} className="flex gap-2 items-end">
                  <label className="flex-1 text-small"><span className="sr-only">Poste</span><input className={field} value={l.name} placeholder="Salle" onChange={(e) => set({ lines: x.lines.map((y, k) => (k === i ? { ...y, name: e.target.value } : y)) })} /></label>
                  <div className="w-36"><CurrencyInput label="Budget" value={l.budget} onChange={(v) => set({ lines: x.lines.map((y, k) => (k === i ? { ...y, budget: v } : y)) })} /></div>
                  <Button variant="ghost" aria-label="Retirer" onClick={() => set({ lines: x.lines.filter((_, k) => k !== i) })}>×</Button>
                </div>
              ))}
              <Button onClick={() => set({ lines: [...x.lines, { name: "", budget: null }] })}>+ Ajouter un poste</Button>
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <label className="block text-small"><span className="text-muted">Financé par</span>
            <select className={field} value={x.fundingSource} onChange={(e) => set({ fundingSource: e.target.value })}>{Object.entries(FUNDING_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <CurrencyInput label="Versement mensuel prévu" value={x.monthlyPlanned} onChange={(v) => set({ monthlyPlanned: v })} hint={plan.required != null ? "Le versement requis s'affiche dans le plan ci-dessous." : undefined} />
          <label className="block text-small"><span className="text-muted">Priorité (1 = la plus haute)</span>
            <select className={field} value={x.priority} onChange={(e) => set({ priority: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          {x.type === "wealth" && (
            <label className="block text-small"><span className="text-muted">Rendement annuel attendu (%) — hypothèse, pas une promesse</span>
              <input type="number" step={0.5} min={-5} max={15} className={field} value={x.expectedReturnPct ?? ""} onChange={(e) => set({ expectedReturnPct: e.target.value === "" ? null : Number(e.target.value) })} /></label>
          )}
          {x.type === "project" && (
            <label className="block text-small"><span className="text-muted">Catégorie liée automatiquement (facultatif)</span>
              <select className={field} value={x.linkedCategory} onChange={(e) => set({ linkedCategory: e.target.value })}><option value="">— Aucune —</option>{cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}</select>
              <span className="text-caption text-muted">Les montants saisis dans cette catégorie seront comptés comme dépenses du projet.</span></label>
          )}
        </div>
      )}

      {step >= 1 && (
        <section aria-live="polite" className="card p-4 text-sm space-y-1" aria-label="Plan">
          <div className="flex items-center justify-between"><span className="font-medium">Plan</span><FeasBadge f={plan.feasibility} /></div>
          <p>Cible : {r.input.target == null ? "—" : <Amount value={r.input.target} digits={0} />} <span className="text-muted">({r.targetSource})</span> · Actuel : {r.input.current == null ? "—" : <Amount value={r.input.current} digits={0} />} <span className="text-muted">({r.currentSource})</span></p>
          <p>Versement requis : {plan.required == null ? "—" : <Amount value={plan.required} digits={0} />}/mois{plan.monthsLeft != null ? ` sur ${plan.monthsLeft} mois` : ""} · Atteint au rythme prévu : {fmtMonth(plan.completion)}</p>
          {plan.options.length > 0 && <p className="text-muted"><PlanOptions options={plan.options} /></p>}
          {[...r.reasons, ...plan.reasons].length > 0 && <p className="text-caption text-muted">{[...new Set([...r.reasons, ...plan.reasons])].join(" · ")}</p>}
        </section>
      )}

      <div className="flex justify-between">
        <Button variant="ghost" onClick={() => (step === 0 ? router.push("/plan/objectifs") : setStep(step - 1))}>{step === 0 ? "Annuler" : "Retour"}</Button>
        {step < 2 ? <Button variant="primary" disabled={step === 1 && (!x.name.trim() || !fixedOK)} onClick={() => setStep(step + 1)}>Continuer</Button>
          : <Button variant="primary" disabled={busy || !x.name.trim()} onClick={create}>{busy ? "Création…" : "Créer l'objectif"}</Button>}
      </div>
    </div>
  );
}
