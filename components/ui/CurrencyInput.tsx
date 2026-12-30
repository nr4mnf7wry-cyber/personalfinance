"use client";
import clsx from "clsx";
import { useEffect, useId, useState } from "react";
import { formatNumber } from "@/lib/format";
import { msg } from "@/lib/i18n/ui";


// Saisie d'un montant en euros.
//  - Vide ≠ 0 : un champ vide renvoie null (« non renseigné »), jamais 0 implicitement.
//  - Accepte la virgule ou le point décimal et les espaces (« 1 234,50 »).
//  - Mis en forme à la sortie du champ (fr-BE), validation en ligne (aria-invalid + message).
export function parseAmount(raw: string): number | null | "invalid" {
  const t = raw.replace(/[\s\u00a0\u202f€]/g, "");
  if (t === "") return null;
  // « 1.234,56 » → 1234.56 ; « 1234.56 » → 1234.56 ; « 1234,56 » → 1234.56
  const n = /,/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t;
  if (!/^-?\d+(\.\d+)?$/.test(n)) return "invalid";
  return Number(n);
}

const fmt = (v: number) => formatNumber(v, 2, 2);

export default function CurrencyInput({ label, value, onChange, hint, quiet = false, min, max, allowNegative = false, required = false, id: idProp, className, mark }: {
  label: string; /** signe devant le libellé (compte à deux : à qui) */ mark?: React.ReactNode; value: number | null; onChange: (v: number | null) => void; hint?: string;
  /** Sans le rappel « Vide = non renseigné » sous le champ (quand la section l'explique une seule fois). */
  quiet?: boolean;
  min?: number; max?: number; allowNegative?: boolean; required?: boolean; id?: string; className?: string;
}) {
  const auto = useId(); const id = idProp ?? auto;
  const [text, setText] = useState(value == null ? "" : fmt(value));
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(value == null ? "" : fmt(value)); }, [value, focused]);

  const validate = (raw: string) => {
    const v = parseAmount(raw);
    if (v === "invalid") return { v: null, err: "Montant non reconnu (ex. 1 234,50)." };
    if (v == null) return { v: null, err: required ? "Montant requis." : null };
    if (!allowNegative && v < 0) return { v: null, err: "Le montant doit être positif." };
    if (min != null && v < min) return { v: null, err: `Minimum ${fmt(min)} €.` };
    if (max != null && v > max) return { v: null, err: `Maximum ${fmt(max)} €.` };
    return { v, err: null };
  };

  return (
    <div className={clsx("min-w-0", className)}>
      <label htmlFor={id} className="flex items-center gap-2 text-small text-muted mb-1">{mark}{label}</label>
      <div className="relative">
        <input id={id} data-money-input="" inputMode="decimal" autoComplete="off" value={text}
          aria-invalid={!!error} aria-describedby={`${id}-help`}
          onFocus={() => setFocused(true)}
          onChange={(e) => { setText(e.target.value); const r = validate(e.target.value); setError(r.err); if (!r.err) onChange(r.v); }}
          onBlur={() => { setFocused(false); const r = validate(text); setError(r.err); if (!r.err) setText(r.v == null ? "" : fmt(r.v)); }}
          placeholder={msg("ui.currencyInput.non_renseigne")}
          className={clsx("w-full rounded-lg border bg-surface pl-3 pr-8 py-2 text-body text-right tabular-nums",
            error ? "border-negative" : "border-gray-300")} />
        <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted text-small">€</span>
      </div>
      <p id={`${id}-help`} className={clsx("text-caption mt-1", error ? "text-negative" : "text-muted")}>
        {error ?? hint ?? (value == null && !quiet ? "Vide = non renseigné (différent de zéro)." : "")}
      </p>
    </div>
  );
}
