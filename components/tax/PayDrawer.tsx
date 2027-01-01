"use client";
// Impôts › Salaire, dans un tiroir : le calcul d'un mois (ou du 13e mois, du pécule) étape par étape avec ses sources,
// et « Votre salaire », dont le net suit chaque frappe.
import { useState } from "react";
import { PAY_LABEL, savePay } from "@/components/tax/PaySection";
import { Field, Num, YesNo } from "@/components/tax/profile/fields";
import { ParamList } from "@/components/tax/TaxLines";
import { emptyPay, type PayView } from "@/components/tax/usePay";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import Drawer from "@/components/ui/Drawer";
import { inputClass } from "@/components/ui/Field";
import Masked from "@/components/ui/Masked";
import Signed from "@/components/ui/Signed";
import { MONTH_LABELS } from "@/lib/budget/categories";
import type { PayKind, PayStep } from "@/lib/tax/net";
import { MARITAL, emptyEmployee, emptyPerson, type Dependant, type Marital, type TaxProfile } from "@/lib/tax/profile";

function Step({ s }: { s: PayStep }) {
  const line = <><span className="pay-step-label">{s.label}{s.rule && <small><Masked text={s.rule} /></small>}</span>{s.total ? <Amount value={Math.abs(s.value)} /> : <Signed value={s.value} digits={2} neutral />}</>;
  return s.params.length ? <details className={s.total ? "is-total" : ""}><summary>{line}</summary><div className="text-caption pb-3"><ParamList params={s.params} /></div></details> : <div className={s.total ? "is-total" : ""}>{line}</div>;
}

export function PayDetail({ v, kind, year }: { v: PayView; kind: PayKind; year: number }) {
  const row = v.year?.rows.find((r) => r.kind === kind); const [at, setAt] = useState<number | null>(null);
  if (!row) return <p className="text-small text-muted">—</p>;
  const first = kind === "salaire" && v.month ? row.pays.indexOf(v.month) : row.pays.length - 1; const pay = row.pays[at ?? Math.max(0, first)] ?? row.pays[0]; const s = v.settled?.find((x) => x.kind === kind);
  return (
    <div className="space-y-6">
      {row.pays.length > 1 && <select aria-label="Mois" className={inputClass} value={row.pays.indexOf(pay)} onChange={(e) => setAt(Number(e.target.value))}>{row.pays.map((p, i) => <option key={i} value={i}>{MONTH_LABELS[p.month - 1]} {year}{p.real ? " · fiche de paie" : ""}</option>)}</select>}
      <div className="pay-steps">{pay.steps.map((x, i) => <Step key={i} s={x} />)}</div>
      {pay.notes.length > 0 && <ul className="text-small text-warning space-y-1">{pay.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      {s && <dl className="pay-settle"><div><dt>Retenu en {year}</dt><dd><Amount value={s.withheld} digits={0} /></dd></div><div><dt>Impôt estimé</dt><dd><Amount value={s.due} digits={0} /></dd></div><div><dt>{s.gap >= 0 ? "Trop retenu" : "Pas assez retenu"}</dt><dd className={s.gap >= 0 ? "text-positive" : "text-negative"}><Amount value={Math.abs(s.gap)} digits={0} /></dd></div></dl>}
    </div>
  );
}

const blank = (d: Dependant) => d.kind === "child" && !d.label && d.birthYear == null && !d.disabled && !d.coParenting && d.netResources == null && d.childcareDays == null && d.childcarePaid == null;
const noEmployee = (e: TaxProfile["persons"][number]["employee"]) => !e || Object.values(e).every((x) => x == null);
const child = (): Dependant => ({ kind: "child", label: "", birthYear: null, disabled: false, coParenting: false, netResources: null, childcareDays: null, childcarePaid: null });

export function PayForm({ v, t }: { v: PayView; t: TaxSheet }) {
  const p = t.profile!; const s = v.setup ?? emptyPay(null); const set = (patch: Parameters<typeof savePay>[2]) => savePay(t, v.person, patch);
  const up = (fn: (d: TaxProfile) => void) => { const d: TaxProfile = JSON.parse(JSON.stringify(p)); fn(d); t.setProfile(d); };
  const joint = p.marital === "married" || p.marital === "legal_cohab"; const kids = p.dependants.filter((d) => d.kind === "child"); const detailed = kids.filter((d) => !blank(d)).length;
  // Un enfant décrit dans le profil n'est jamais retiré d'ici : seulement les lignes encore vides
  const setKids = (n: number | null) => up((d) => { let have = d.dependants.filter((x) => x.kind === "child").length; const want = Math.max(detailed, Math.min(12, Math.round(n ?? 0))); while (have < want && d.dependants.length < 12) { d.dependants.push(child()); have++; } while (have > want) { const i = d.dependants.map(blank).lastIndexOf(true); if (i < 0) break; d.dependants.splice(i, 1); have--; } });
  // Sans revenus, le partenaire n'a pas de salaire à remplir ; un salaire déjà décrit n'est jamais effacé d'ici
  const setSpouse = (x: boolean | null) => {
    set({ spouse: x == null ? null : x ? "income" : "none" }); const i = v.person === 0 ? 1 : 0, o = p.persons[i]; if (!o || x == null || !noEmployee(o.employee) || o.selfEmployed || o.replacement) return;
    up((d) => { d.persons[i].employee = x ? d.persons[i].employee ?? emptyEmployee() : null; });
  };
  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 gap-4">
        <CurrencyInput label="Brut par mois" value={s.gross} onChange={(x) => set({ gross: x })} quiet />
        <CurrencyInput label="Avantages de toute nature par mois" value={s.benefits} onChange={(x) => set({ benefits: x })} quiet />
        <YesNo label="13e mois" value={s.thirteenth == null ? null : s.thirteenth > 0} onChange={(x) => set({ thirteenth: x == null ? null : x ? 100 : 0 })} />
        {s.thirteenth != null && s.thirteenth > 0 && <Num label="13e mois, en % d'un mois" value={s.thirteenth} min={1} max={200} onChange={(x) => { if (x != null && x > 0) set({ thirteenth: x }); }} />}
        <YesNo label="Double pécule de vacances" value={s.holiday} onChange={(x) => set({ holiday: x })} />
      </div>
      <div className="grid sm:grid-cols-2 gap-4 pt-6 border-t border-line">
        <Field label="État civil">{(id) => <select id={id} className={`mt-1 ${inputClass}`} value={p.marital ?? ""} onChange={(e) => up((d) => { d.marital = (e.target.value || null) as Marital | null; if ((d.marital === "married" || d.marital === "legal_cohab") && d.persons.length < 2) d.persons.push(emptyPerson("Partenaire")); })}>
          <option value="">Non renseigné</option>{Object.entries(MARITAL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</Field>
        <Num label="Enfants à charge" value={kids.length || null} min={detailed} max={12} onChange={setKids} />
        {joint && <YesNo label="Partenaire avec des revenus" value={s.spouse == null ? null : s.spouse === "income"} onChange={setSpouse} />}
        {joint && <YesNo label="Mariage ou cohabitation légale cette année" value={p.statusChangedThisYear} onChange={(x) => up((d) => { d.statusChangedThisYear = x; })} />}
        {joint && kids.length > 0 && <YesNo label="Enfants sur cette fiche de paie" value={s.children} onChange={(x) => set({ children: x })} />}
        {!joint && kids.length > 0 && <YesNo label="Parent isolé" value={p.singleParent} onChange={(x) => up((d) => { d.singleParent = x; })} />}
        <Num label="Taux communal (%)" value={p.municipalRate} step={0.1} min={0} max={20} onChange={(x) => up((d) => { d.municipalRate = x; })} />
      </div>
    </div>
  );
}

export default function PayDrawer({ what, v, t, year, onClose }: { what: PayKind | "votre-salaire" | null; v: PayView | undefined; t: TaxSheet; year: number; onClose: () => void }) {
  const form = what === "votre-salaire"; const failed = t.save.state === "error" || t.salary.state === "error";
  return (
    <Drawer open={!!what && !!v} title={!what ? "" : `${form ? "Votre salaire" : PAY_LABEL[what]}${v?.name ? ` · ${v.name}` : ""}`} onClose={onClose}
      footer={form ? <><p className="pay-live" role="status">{failed ? <span className="text-negative text-small">Non enregistré</span> : v?.month ? <><small>Net par mois</small><Amount value={v.month.net} /></> : null}</p><Button variant="primary" size="md" onClick={onClose}>Terminé</Button></> : undefined}>
      {what && v && (form ? <PayForm v={v} t={t} /> : <PayDetail v={v} kind={what} year={year} />)}
    </Drawer>
  );
}
