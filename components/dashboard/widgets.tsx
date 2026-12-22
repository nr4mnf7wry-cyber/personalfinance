"use client";

import Link from "next/link";
import Amount from "@/components/ui/Amount";
import { formatPct } from "@/lib/format";
import { msg } from "@/lib/i18n/dashboard";

export function Kpi({ label, value, pct, note, badge }: { label: string; value: number | null; pct?: boolean; note?: React.ReactNode; badge?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-muted flex items-center gap-1.5">{label}{badge && <span className="rounded bg-gray-100 px-1 text-[11px] text-gray-600">{badge}</span>}</dt>
      <dd className="text-base font-semibold tabular-nums mt-0.5 text-ink">
        {value == null ? <span className="text-muted font-normal">—<span className="sr-only">{msg("dashboard.kpi.non_disponible_2")}</span></span> : pct ? formatPct(value, 1) : <Amount value={value} />}
      </dd>
      {note && <p className="text-caption text-muted mt-0.5">{note}</p>}
    </div>
  );
}

export const SEV_LABEL = { info: "Information", attention: "Attention", action: "Action requise" } as const;
export function SeverityIcon({ severity }: { severity: "info" | "attention" | "action" }) {
  const cls = severity === "action" ? "text-negative" : severity === "attention" ? "text-caution" : "text-info";
  return (
    <span className={`mt-0.5 shrink-0 ${cls}`} title={SEV_LABEL[severity]}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        {severity === "info" ? <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>
          : severity === "attention" ? <><path d="M12 3l9.5 17h-19z" /><path d="M12 10v4M12 17h.01" /></>
          : <><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16h.01" /></>}
      </svg>
      <span className="sr-only">{SEV_LABEL[severity]} :</span>
    </span>
  );
}

export function Widget({ title, href, linkLabel, badge, children }: { title: string; href?: string; linkLabel?: string; badge?: string; children: React.ReactNode }) {
  return (
    <div className="card p-5 h-full flex flex-col">
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="min-w-0 text-sm font-medium text-muted flex flex-wrap items-center gap-x-1.5 gap-y-1">{title}{badge && <span className="whitespace-nowrap rounded bg-gray-100 px-1.5 text-[11px] font-normal text-gray-600">{badge}</span>}</h2>
        {href && <Link href={href} className="text-xs text-accent-strong hover:underline underline-offset-2 whitespace-nowrap">{linkLabel} →</Link>}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}

// Résumés textuels des mini-graphiques (alternative pour lecteurs d'écran).
// Ils décrivent la tendance sans montant : rien à masquer en mode confidentialité.
export function chartSummaryFlows(rows: { label: string; Revenus: number | null; Dépenses: number | null }[]) {
  const known = rows.filter((r) => r.Revenus != null);
  const deficit = known.filter((r) => (r.Dépenses ?? 0) > (r.Revenus ?? 0)).map((r) => r.label);
  return `Revenus et dépenses sur ${rows.length} mois (${known.length} mois saisis). ${deficit.length ? `Dépenses supérieures aux revenus en ${deficit.join(", ")}.` : "Revenus supérieurs aux dépenses chaque mois saisi."}`;
}
export function chartSummaryWealth(rows: { label: string; total: number | null }[]) {
  const known = rows.filter((r) => r.total != null) as { label: string; total: number }[];
  const first = known[0], last = known[known.length - 1];
  const dir = last.total > first.total ? "en hausse" : last.total < first.total ? "en baisse" : "stable";
  return `Patrimoine net ${dir} entre ${first.label} et ${last.label} (${known.length} mois avec solde sur ${rows.length}).`;
}
