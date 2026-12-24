"use client";

import { useId } from "react";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { inputClass } from "@/components/ui/Field";
import InfoTip from "@/components/ui/InfoTip";
import Masked from "@/components/ui/Masked";
import { msg } from "@/lib/i18n/tax";
import type { TaxProfile } from "@/lib/tax/profile";

export function Field({ label, tip, children, from }: { label: string; tip?: string; children: (id: string) => React.ReactNode; from?: string }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1"><label htmlFor={id} className="text-small text-muted">{label}</label>{tip && <InfoTip text={tip} />}</div>
      {children(id)}
      {from && <p className="text-caption text-info mt-0.5"><Masked text={from} /></p>}
    </div>
  );
}
export function Num({ label, value, onChange, tip, min, max, step = 1 }: { label: string; value: number | null; onChange: (v: number | null) => void; tip?: string; min?: number; max?: number; step?: number }) {
  return <Field label={label} tip={tip}>{(id) => <input id={id} type="number" inputMode="decimal" min={min} max={max} step={step} className={`mt-1 ${inputClass}`} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />}</Field>;
}
export function Eur({ label, value, onChange, tip, from, allowNegative }: { label: string; value: number | null; onChange: (v: number | null) => void; tip?: string; from?: string; allowNegative?: boolean }) {
  return (
    <div className="min-w-0">
      <CurrencyInput label={label} value={value} onChange={onChange} allowNegative={allowNegative} hint={from} />
      {tip && <p className="text-caption text-muted mt-0.5"><Masked text={tip} /></p>}
    </div>
  );
}
export function YesNo({ label, value, onChange, tip }: { label: string; value: boolean | null; onChange: (v: boolean | null) => void; tip?: string }) {
  return (
    <Field label={label} tip={tip}>{(id) => (
      <select id={id} className={`mt-1 ${inputClass}`} value={value == null ? "" : value ? "1" : "0"} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value === "1")}>
        <option value="">{msg("tax.currencyInput.non_renseigne")}</option><option value="1">{msg("tax.fields.oui")}</option><option value="0">{msg("tax.fields.non")}</option>
      </select>
    )}</Field>
  );
}
export function Text({ label, value, onChange, placeholder }: { label: string; value: string | null; onChange: (v: string | null) => void; placeholder?: string }) {
  return <Field label={label}>{(id) => <input id={id} className={`mt-1 ${inputClass}`} value={value ?? ""} maxLength={60} placeholder={placeholder} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)} />}</Field>;
}
export const Grid = ({ children }: { children: React.ReactNode }) => <div className="grid sm:grid-cols-2 gap-4">{children}</div>;
export const Block = ({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) => (
  // Section de formulaire : intitulé à gauche, champs à droite sur ordinateur ; séparée par un filet (pas de carte)
  <section className="form-section"><div className="form-section-head"><h3 className="text-sm font-semibold text-ink">{title}</h3>{action}</div><div className="space-y-4 min-w-0">{children}</div></section>
);

export type StepProps = { p: TaxProfile; up: (fn: (d: TaxProfile) => void) => void };
