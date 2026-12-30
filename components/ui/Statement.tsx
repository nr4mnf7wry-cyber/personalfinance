"use client";
// En-tête « relevé » commun à toutes les pages : UN chiffre principal (ce que l'on vient chercher), son explication
// sur une ligne, des chiffres d'appui à droite, une ligne d'état discrète (chaque point mène à sa correction).
// Présentation seulement : les valeurs viennent des calculs existants de chaque page.
import Link from "next/link";
import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import { useCountUp } from "@/lib/hooks/useCountUp";

/** Chiffre principal : compte jusqu'à sa valeur exacte (lib/hooks/useCountUp). */
function CountUp({ value, digits }: { value: number; digits: number }) { return <Amount value={useCountUp(value)} digits={digits} />; }

export type StatementAside = { label: string; value: number | null; digits?: number; sub?: React.ReactNode };
export type StatementStatus = { text: React.ReactNode; href?: string; onClick?: () => void; tone?: "warning" | "negative" | "muted" };

export default function Statement({ label, value, digits = 0, unknown = "—", tip, tone, figureClassName = "", explain, aside, status, children, ariaLabel }: {
  label: string; value: number | null; digits?: number; unknown?: React.ReactNode; tip?: string; tone?: "positive" | "negative";
  figureClassName?: string; explain?: React.ReactNode; aside?: StatementAside[]; status?: StatementStatus[]; children?: React.ReactNode; ariaLabel?: string;
}) {
  return (
    <section aria-label={ariaLabel ?? label} className="statement">
      <div className="statement-hero">
        <div className="min-w-0">
          <p className="statement-label">{label}{tip && <InfoTip text={tip} />}</p>
          {value == null
            ? <p className="statement-figure is-unknown">{unknown}</p>
            : <p className={`statement-figure ${tone === "negative" ? "text-negative" : tone === "positive" ? "text-positive" : ""} ${figureClassName}`}><CountUp value={value} digits={digits} /></p>}
        </div>
        {aside && aside.length > 0 && (
          <dl className="statement-aside">
            {aside.map((a) => <div key={a.label}><dt>{a.label}</dt><dd>{a.value == null ? "—" : <Amount value={a.value} digits={a.digits ?? 0} />}{a.sub && <small>{a.sub}</small>}</dd></div>)}
          </dl>
        )}
      </div>
      {explain && <div className="statement-explain">{explain}</div>}
      {status && status.length > 0 && (
        <p className="statement-status" role="status">
          {status.map((s, i) => {
            const cls = `is-${s.tone ?? "warning"}`;
            return <span key={i} className={cls}>{s.href ? <Link href={s.href}>{s.text}</Link> : s.onClick ? <button type="button" onClick={s.onClick}>{s.text}</button> : s.text}</span>;
          })}
        </p>
      )}
      {children}
    </section>
  );
}
