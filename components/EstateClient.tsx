"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { privateValue, debtRemaining } from "@/lib/metrics";
import { EstateAsset, KIND_LABEL, OWNERSHIP_LABEL, assetValue, ownedShare, beneficiaryIssues, estateTotals } from "@/lib/estate";
import { Money } from "@/components/BlurToggle";
import Button, { buttonClass } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { PageSkeleton, EmptyState, ErrorState } from "@/components/ui/States";
import InfoTip from "@/components/ui/InfoTip";
import Drawer from "@/components/ui/Drawer";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { useToast } from "@/components/ui/Toast";
import { usePreferences } from "@/lib/usePreferences";

type Ben = EstateAsset["beneficiaries"][number];
type Draft = Omit<EstateAsset, "id"> & { id?: string };
const EMPTY: Draft = { kind: "bank_account", label: "", institution: null, linkedType: null, linkedId: null, valueEstimate: null, ownershipType: "full", ownershipPct: 100, coOwners: null, contact: null, documentLocation: null, notes: null, beneficiaries: [] };

/** Valeurs des biens liés, calculées par les mêmes fonctions que le reste de l'application. */
export function useLinkedValues() {
  const s = useWealthSnapshot();
  const linked = useMemo(() => {
    const instruments: Record<string, number | null> = {};
    for (const it of s.portfolio.items) instruments[it.key] = it.valueEur ?? null;
    const privates: Record<string, number> = {};
    for (const p of s.privateInvestments) privates[p.id] = privateValue([p], s.rates);
    const debts: Record<string, number> = {};
    for (const d of s.debts) debts[d.id] = debtRemaining([d]);
    return { instruments, privates, debts };
  }, [s.portfolio, s.privateInvestments, s.debts, s.rates]);
  const options = useMemo(() => ({
    instrument: s.positions.filter((p) => p.quantity > 0).map((p) => { const ins: any = s.instruments.find((i: any) => i.id === p.key); return { id: p.key, name: ins?.name ?? p.ticker, pension: ins?.type === "pension_fund" || ins?.type === "pension_insurance", employer: s.employer.instrumentIds.has(p.key) }; }),
    private_investment: s.privateInvestments.filter((p: any) => !p.closedAt).map((p: any) => ({ id: p.id, name: p.name })),
    debt: s.debts.map((d: any) => ({ id: d.id, name: d.name })),
  }), [s.positions, s.instruments, s.privateInvestments, s.debts]);
  return { snapshot: s, linked, options };
}

export function RegionalNotice() {
  return (
    <div className="rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink">
      <p className="font-medium">Inventaire d'organisation — pas un calcul successoral</p>
      <p className="mt-1 text-muted">
        Le droit successoral et les droits de succession dépendent de la Région du dernier domicile du défunt (Flandre, Bruxelles-Capitale, Wallonie) :
        barèmes, abattements et règles d'assurance-vie diffèrent. L'application ne calcule aucun droit de succession. Pour toute décision
        (testament, donation, clause bénéficiaire, démembrement), consultez un notaire.
      </p>
    </div>
  );
}

export default function EstateClient() {
  const confirm = useConfirm();
  const toast = useToast();
  const { snapshot, linked, options } = useLinkedValues();
  const [assets, setAssets] = useState<EstateAsset[]>([]);
  const [encryption, setEncryption] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [household, setHousehold] = useState<{ id: string; name: string; assets: EstateAsset[] }[]>([]);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/estate");
      if (!r.ok) throw new Error();
      const j = await r.json();
      setAssets(j.assets); setEncryption(j.encryption); setError(null);
    } catch { setError("Impossible de charger l'inventaire."); }
    finally { setLoading(false); }
    fetch("/api/household/estate").then((r) => (r.ok ? r.json() : { members: [] })).then((j) => setHousehold(j.members ?? [])).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  const valueOf = useCallback((a: EstateAsset) => assetValue(a, linked), [linked]);
  const totals = useMemo(() => estateTotals(assets, valueOf), [assets, valueOf]);

  const save = async () => {
    if (!draft) return;
    setSaveError(null);
    const { id, ...body } = draft;
    const r = await fetch(id ? `/api/estate/${id}` : "/api/estate", { method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { setSaveError((await r.json().catch(() => ({}))).error ?? "Enregistrement impossible."); return; }
    toast(id ? "Élément mis à jour." : "Élément ajouté.");
    setDraft(null); load();
  };
  const remove = async (a: EstateAsset) => {
    if (!(await confirm({ title: `Supprimer « ${a.label} » ?`, message: "Le bien et ses bénéficiaires seront supprimés de l'inventaire.", confirmLabel: "Supprimer", danger: true }))) return;
    const r = await fetch(`/api/estate/${a.id}`, { method: "DELETE" });
    toast(r.ok ? "Élément supprimé." : "Suppression impossible.", r.ok ? "success" : "error"); load();
  };

  // Plan d'actionnariat : administrateur et règles de vesting / perte saisis dans les plans (références seulement)
  const { prefs } = usePreferences();
  const planDefaults = (instrumentId: string) => {
    const lot = (snapshot.employer.lots as any[]).find((l) => l.key === instrumentId && l.planName);
    const plan = (prefs.employerPlans ?? []).find((p) => p.name === lot?.planName) ?? (prefs.employerPlans ?? [])[0];
    if (!plan) return {};
    return { institution: plan.administrator ?? null, contact: plan.contact ?? null,
      notes: [`Plan : ${plan.name}${plan.employer ? ` (${plan.employer})` : ""}.`, plan.notes ? `Règles en cas de départ ou de décès : ${plan.notes}` : "Règles de vesting / perte en cas de départ ou de décès : à vérifier dans le règlement du plan."].join("\n") };
  };

  // Ajout rapide : éléments de l'application pas encore repris dans l'inventaire
  const suggestions = useMemo(() => {
    const used = new Set(assets.map((a) => `${a.linkedType}:${a.linkedId}`));
    const out: { linkedType: "instrument" | "private_investment" | "debt"; id: string; name: string; kind: string }[] = [];
    options.instrument.forEach((o) => !used.has(`instrument:${o.id}`) && out.push({ linkedType: "instrument", id: o.id, name: o.name, kind: (o as any).employer ? "employer_plan" : (o as any).pension ? "pension" : "investment_account" }));
    options.private_investment.forEach((o) => !used.has(`private_investment:${o.id}`) && out.push({ linkedType: "private_investment", id: o.id, name: o.name, kind: "other" }));
    options.debt.forEach((o) => !used.has(`debt:${o.id}`) && out.push({ linkedType: "debt", id: o.id, name: o.name, kind: "debt" }));
    return out;
  }, [assets, options]);

  if (loading || snapshot.loading) return <PageSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const groups = Object.keys(KIND_LABEL).map((k) => ({ kind: k, items: assets.filter((a) => a.kind === k) })).filter((g) => g.items.length);

  return (
    <div className="space-y-6 min-w-0">
      <RegionalNotice />

      {!encryption && (
        <div role="alert" className="rounded-xl border border-negative/40 bg-negative-soft px-4 py-3 text-sm">
          <p className="font-medium text-negative">Chiffrement non configuré</p>
          <p className="mt-1 text-muted">Les coordonnées, emplacements de documents, notes et bénéficiaires sont chiffrés avant stockage. L'administrateur doit définir la variable <code>FIELD_ENCRYPTION_KEY</code> sur le serveur ; d'ici là, l'enregistrement est bloqué.</p>
        </div>
      )}

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-h2 text-ink">Aperçu de vos quotes-parts <InfoTip text="Somme de votre quote-part de chaque bien (valeur × % détenu). Biens liés : valeur reprise de l'application (cours, valorisation, capital restant dû). Usufruit / nue-propriété : non chiffrés, car leur valeur dépend de l'âge de l'usufruitier et de barèmes régionaux. Ce n'est pas une base imposable." /></h2>
          <span className="text-xs text-muted">Estimation indicative</span>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div><dt className="text-xs text-muted">Actifs</dt><dd className="text-lg font-semibold"><Money value={totals.gross} digits={0} /></dd></div>
          <div><dt className="text-xs text-muted">Dettes</dt><dd className={`text-lg font-semibold ${totals.debts > 0 ? "text-negative" : ""}`}><Money value={totals.debts} digits={0} /></dd></div>
          <div><dt className="text-xs text-muted">Net</dt><dd className="text-lg font-semibold"><Money value={totals.net} digits={0} /></dd></div>
          <div><dt className="text-xs text-muted">Non chiffrés</dt><dd className="text-lg font-semibold">{totals.unknown}</dd></div>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => { setSaveError(null); setDraft({ ...EMPTY }); }} disabled={!encryption}>Ajouter un élément</Button>
          <Link href="/patrimoine/succession/dossier" className={buttonClass("secondary")}>Dossier familial (imprimer / PDF)</Link>
        </div>
      </section>

      <Drawer open={!!draft} title={draft?.id ? "Modifier l'élément" : "Nouvel élément"} onClose={() => setDraft(null)}
        footer={draft && (
          <>
            <Button onClick={() => setDraft(null)}>Annuler</Button>
            <Button variant="primary" onClick={save} disabled={!draft.label.trim() || draft.beneficiaries.some((b) => !b.name.trim())}>Enregistrer</Button>
          </>
        )}>
        {draft && <AssetForm draft={draft} setDraft={setDraft} options={options} error={saveError} />}
      </Drawer>

      {suggestions.length > 0 && encryption && (
        <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <h2 className="text-h2 text-ink">Repris de l'application</h2>
          <p className="text-sm text-muted">Ces éléments existent dans vos investissements ou dettes mais ne figurent pas encore dans l'inventaire.</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <li key={`${s.linkedType}:${s.id}`}>
                <button type="button" className={buttonClass("secondary")} onClick={() => { setSaveError(null); setDraft({ ...EMPTY, kind: s.kind, label: s.name, linkedType: s.linkedType, linkedId: s.id, ...(s.kind === "employer_plan" ? planDefaults(s.id) : {}) }); }}>+ {s.name}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {assets.length === 0 ? (
        <EmptyState title="Inventaire vide" hint="Listez où se trouvent vos comptes, contrats et documents pour faciliter la tâche de vos proches. N'enregistrez jamais de mot de passe, code ou numéro de compte." />
      ) : groups.map((g) => (
        <section key={g.kind} className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{KIND_LABEL[g.kind]}</h2>
          <ul className="space-y-2">
            {g.items.map((a) => {
              const v = valueOf(a); const share = ownedShare(a, v); const issues = beneficiaryIssues(a); const open = revealed[a.id];
              return (
                <li key={a.id} className="rounded-xl border border-line bg-surface p-4 min-w-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-ink break-words">{a.label}</p>
                      <p className="text-xs text-muted">{[a.institution, a.kind === "instruction" ? null : OWNERSHIP_LABEL[a.ownershipType] + (a.ownershipType === "joint" ? ` (${a.ownershipPct} %)` : ""), a.linkedType ? "valeur liée à l'application" : null].filter(Boolean).join(" · ")}</p>
                    </div>
                    {a.kind !== "instruction" && (
                      <div className="text-right">
                        {share != null ? <Money value={share} digits={0} className="font-semibold" /> : <span className="text-sm text-muted">{v == null ? "Valeur inconnue" : "Non chiffré"}</span>}
                        {share != null && v != null && share !== v && <p className="text-xs text-muted">sur <Money value={v} digits={0} /></p>}
                      </div>
                    )}
                  </div>
                  {a.beneficiaries.length > 0 && (
                    <p className="mt-2 text-sm"><span className="text-muted">Bénéficiaires : </span>{open ? a.beneficiaries.map((b) => `${b.name}${b.relation ? ` (${b.relation})` : ""}${b.sharePct != null ? ` ${b.sharePct} %` : ""}${b.rank > 1 ? ` — rang ${b.rank}` : ""}`).join(", ") : `${a.beneficiaries.length} désigné(s)`}</p>
                  )}
                  {issues.map((i) => <p key={i} className="mt-1 text-xs text-warning">⚠ {i}</p>)}
                  {open && (
                    <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                      {a.coOwners && <div><dt className="text-xs text-muted">Copropriétaires</dt><dd className="break-words">{a.coOwners}</dd></div>}
                      {a.contact && <div><dt className="text-xs text-muted">Contact</dt><dd className="break-words">{a.contact}</dd></div>}
                      {a.documentLocation && <div><dt className="text-xs text-muted">Où trouver les documents</dt><dd className="break-words">{a.documentLocation}</dd></div>}
                      {a.notes && <div className="sm:col-span-2"><dt className="text-xs text-muted">Notes</dt><dd className="whitespace-pre-wrap break-words">{a.notes}</dd></div>}
                    </dl>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="ghost" onClick={() => setRevealed((r) => ({ ...r, [a.id]: !open }))} aria-expanded={open}>{open ? "Masquer les détails" : "Afficher les détails"}</Button>
                    <Button variant="ghost" onClick={() => { setSaveError(null); setDraft({ ...a }); }} disabled={!encryption}>Modifier</Button>
                    <Button variant="ghost" onClick={() => remove(a)}>Supprimer</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {household.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-h2 text-ink">Foyer</h2>
          <p className="text-sm text-muted">Inventaires que d'autres membres ont choisi de partager avec vous (lecture seule).</p>
          {household.map((m) => (
            <details key={m.id} className="rounded-xl border border-line bg-surface p-4">
              <summary className="cursor-pointer font-medium">{m.name} — {m.assets.length} élément(s)</summary>
              <ul className="mt-2 space-y-1 text-sm">
                {m.assets.map((a) => (
                  <li key={a.id} className="break-words"><span className="text-muted">{KIND_LABEL[a.kind]} · </span>{a.label}{a.institution ? ` — ${a.institution}` : ""}{a.documentLocation ? ` · documents : ${a.documentLocation}` : ""}</li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}

const field = "w-full rounded-lg border border-gray-300 bg-surface px-3 py-2 text-sm";
function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return <label className="block min-w-0 text-sm"><span className="mb-1 block text-muted">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}</label>;
}

function AssetForm({ draft, setDraft, options, error }: {
  draft: Draft; setDraft: (d: Draft) => void; options: Record<string, { id: string; name: string }[]>;
  error: string | null;
}) {
  const set = (p: Partial<Draft>) => setDraft({ ...draft, ...p });
  const txt = (v: string) => (v.trim() === "" ? null : v);
  const setBen = (i: number, p: Partial<Ben>) => set({ beneficiaries: draft.beneficiaries.map((b, j) => (j === i ? { ...b, ...p } : b)) });
  return (
    <div>
      <p className="text-xs text-muted">Références uniquement : jamais de mot de passe, code PIN, identifiant bancaire ni numéro de compte. Les champs marqués 🔒 sont chiffrés.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Type"><select className={field} value={draft.kind} onChange={(e) => set({ kind: e.target.value })}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Libellé"><input className={field} value={draft.label} onChange={(e) => set({ label: e.target.value })} maxLength={120} placeholder="ex. Assurance-vie branche 21" /></Field>
        <Field label="Institution"><input className={field} value={draft.institution ?? ""} onChange={(e) => set({ institution: txt(e.target.value) })} maxLength={120} /></Field>
        <Field label="Lier à l'application" hint="La valeur suivra alors vos données (cours, valorisation, capital restant dû).">
          <select className={field} value={draft.linkedType && draft.linkedId ? `${draft.linkedType}:${draft.linkedId}` : ""} onChange={(e) => { const [t, ...id] = e.target.value.split(":"); set(e.target.value ? { linkedType: t, linkedId: id.join(":") } : { linkedType: null, linkedId: null }); }}>
            <option value="">— Aucun (valeur estimée) —</option>
            {(["instrument", "private_investment", "debt"] as const).map((t) => options[t].length > 0 && (
              <optgroup key={t} label={{ instrument: "Positions cotées", private_investment: "Non coté", debt: "Dettes" }[t]}>
                {options[t].map((o) => <option key={o.id} value={`${t}:${o.id}`}>{o.name}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>
        {!draft.linkedType && draft.kind !== "instruction" && (
          <CurrencyInput label="Valeur estimée" value={draft.valueEstimate} onChange={(v) => set({ valueEstimate: v })}
            hint={draft.kind === "debt" ? "Montant restant dû (positif). Vide = inconnu." : "Vide = valeur inconnue (non comptée, différent de zéro)."} />
        )}
        <Field label="Régime de propriété">
          <select className={field} value={draft.ownershipType} onChange={(e) => { const t = e.target.value as Draft["ownershipType"]; set({ ownershipType: t, ownershipPct: t === "joint" ? (draft.ownershipPct === 100 ? 50 : draft.ownershipPct) : 100 }); }}>
            {Object.entries(OWNERSHIP_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        {draft.ownershipType === "joint" && <Field label="Votre part (%)"><input className={field} type="number" min={0} max={100} value={draft.ownershipPct} onChange={(e) => set({ ownershipPct: Number(e.target.value) })} /></Field>}
        {draft.ownershipType !== "full" && <Field label="🔒 Autres titulaires"><input className={field} value={draft.coOwners ?? ""} onChange={(e) => set({ coOwners: txt(e.target.value) })} maxLength={200} /></Field>}
        <Field label="🔒 Contact (conseiller, agence, notaire)"><input className={field} value={draft.contact ?? ""} onChange={(e) => set({ contact: txt(e.target.value) })} maxLength={300} /></Field>
        <Field label="🔒 Où trouver les documents"><input className={field} value={draft.documentLocation ?? ""} onChange={(e) => set({ documentLocation: txt(e.target.value) })} maxLength={300} placeholder="ex. classeur bleu, bureau" /></Field>
        <div className="sm:col-span-2"><Field label="🔒 Notes"><textarea className={field} rows={3} value={draft.notes ?? ""} onChange={(e) => set({ notes: txt(e.target.value) })} maxLength={2000} /></Field></div>
      </div>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-ink">🔒 Bénéficiaires désignés</legend>
        <p className="text-xs text-muted">Ce qui figure dans le contrat (clause bénéficiaire) ; rang 2 = à défaut du rang 1.</p>
        <ul className="mt-2 space-y-2">
          {draft.beneficiaries.map((b, i) => (
            <li key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_5rem_4.5rem_auto]">
              <input aria-label="Nom" className={field} value={b.name} onChange={(e) => setBen(i, { name: e.target.value })} placeholder="Nom" maxLength={120} />
              <input aria-label="Lien" className={field} value={b.relation ?? ""} onChange={(e) => setBen(i, { relation: txt(e.target.value) })} placeholder="Lien (conjoint…)" maxLength={60} />
              <input aria-label="Part en %" className={field} type="number" min={0} max={100} value={b.sharePct ?? ""} onChange={(e) => setBen(i, { sharePct: e.target.value === "" ? null : Number(e.target.value) })} placeholder="%" />
              <select aria-label="Rang" className={field} value={b.rank} onChange={(e) => setBen(i, { rank: Number(e.target.value) })}>{[1, 2, 3].map((r) => <option key={r} value={r}>Rang {r}</option>)}</select>
              <Button variant="ghost" onClick={() => set({ beneficiaries: draft.beneficiaries.filter((_, j) => j !== i) })} aria-label={`Retirer le bénéficiaire ${i + 1}`}>Retirer</Button>
            </li>
          ))}
        </ul>
        <Button className="mt-2" onClick={() => set({ beneficiaries: [...draft.beneficiaries, { name: "", relation: null, sharePct: null, rank: 1 }] })} disabled={draft.beneficiaries.length >= 10}>+ Bénéficiaire</Button>
      </fieldset>

      {error && <p role="alert" className="mt-3 text-sm text-negative">{error}</p>}
    </div>
  );
}
