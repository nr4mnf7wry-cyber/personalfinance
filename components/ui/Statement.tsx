"use client";
// Panneau bleu nuit commun à toutes les pages : UN chiffre principal (ce que l'on vient chercher), des chiffres d'appui
// ou une commande à droite, une ligne d'état discrète (chaque point mène à sa correction), la courbe éventuelle dessous.
// Présentation seulement : les valeurs viennent des calculs existants de chaque page.
import Link from "next/link";
import PanelOwner from "@/components/couple/PanelOwner";
import Amount from "@/components/ui/Amount";
import type { Owner } from "@/lib/couple/names";
import { useCountUp } from "@/lib/hooks/useCountUp";

/** Chiffre principal : compte jusqu'à sa valeur exacte (lib/hooks/useCountUp). */
function CountUp({ value, digits }: { value: number; digits: number }) { return <Amount value={useCountUp(value)} digits={digits} />; }

export type StatementAside = { label: string; value: number | null; digits?: number; sub?: React.ReactNode };
export type StatementStatus = { text: React.ReactNode; href?: string; onClick?: () => void; tone?: "warning" | "negative" | "muted" };

export default function Statement({ label, value, digits = 0, unknown = "—", tone, figureClassName = "", explain, aside, right, status, children, ariaLabel, owner }: {
  label: string; value: number | null; digits?: number; unknown?: React.ReactNode; tone?: "positive" | "negative";
  figureClassName?: string; explain?: React.ReactNode; aside?: StatementAside[]; right?: React.ReactNode; status?: StatementStatus[]; children?: React.ReactNode; ariaLabel?: string;
  /** compte à deux : à qui est la ligne affichée (par défaut : la vue de la page) */ owner?: Owner;
}) {
  return (
    <section aria-label={ariaLabel ?? label} className="hero on-navy"><div className="statement">
      <div className="statement-hero">
        <div className="min-w-0">
          <PanelOwner owner={owner} />
          <p className="statement-label">{label}</p>
          {value == null
            ? <p className="statement-figure is-unknown">{unknown}</p>
            : <p className={`statement-figure ${tone === "negative" ? "text-negative" : tone === "positive" ? "text-positive" : ""} ${figureClassName}`}><CountUp value={value} digits={digits} /></p>}
        </div>
        {aside && aside.length > 0 && (
          <dl className="statement-aside">
            {aside.map((a) => <div key={a.label}><dt>{a.label}</dt><dd>{a.value == null ? "—" : <Amount value={a.value} digits={a.digits ?? 0} />}{a.sub && <small>{a.sub}</small>}</dd></div>)}
          </dl>
        )}
        {right}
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
      </div>
      {children}
    </section>
  );
}
