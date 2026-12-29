"use client";
// En-tête « relevé » du mois : le reste à dépenser (le chiffre que l'on vient chercher), le montant par jour,
// et l'équation qui y mène sur une seule ligne. Chaque terme met en évidence ses postes dans le calendrier.
// Mêmes chiffres dans Saisie et Plan › Ce mois (computeCalendarMonth) — aucun calcul ici.
import { memo, useState } from "react";
import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import type { CalendarMonth } from "@/lib/calendar/month";
import { useTween } from "@/lib/hooks/useTween";

export type Focus = "revenus" | "fixes" | "epargne" | "variables" | "planifiees" | null;
const PACE = { neutral: "bg-ink", amber: "bg-warning", red: "bg-negative" } as const;

function Term({ id, label, value, sign, focus, onFocus, sub, still }: { id: Exclude<Focus, null>; label: string; value: number | null; sign?: "−"; focus: Focus; onFocus: (f: Focus) => void; sub?: string; still?: boolean }) {
  const on = focus === id;
  // Terme sans postes dans le calendrier (épargne visée) : affiché, pas cliquable
  if (still) return (
    <>
      {sign && <span className="statement-op" aria-hidden="true">{sign}</span>}
      <span className="statement-term is-static">
        <span className="statement-term-label">{label}{sub && <span className="sr-only"> ({sub})</span>}</span>
        <span className="statement-term-value">{value == null ? "—" : <Amount value={value} digits={0} subtle />}</span>
      </span>
    </>
  );
  return (
    <>
      {sign && <span className="statement-op" aria-hidden="true">{sign}</span>}
      <button type="button" className={`statement-term ${on ? "is-on" : ""}`} aria-pressed={on} onClick={() => onFocus(on ? null : id)}
        title={on ? "Tout afficher" : `Mettre en évidence : ${label.toLowerCase()}`}>
        <span className="statement-term-label">{label}{sub && <span className="sr-only"> ({sub})</span>}</span>
        <span className="statement-term-value">{value == null ? "—" : <Amount value={value} digits={0} subtle />}</span>
      </button>
    </>
  );
}

// Invitation à confirmer le mois : ouverte sur ordinateur ; repliée sur une ligne sur mobile (le premier écran montre le reste et la semaine)
function IntroFold({ children }: { children: React.ReactNode }) {
  // décidé dès le premier rendu (rendu côté client, après les données) : aucun décalage de mise en page
  const [open, setOpen] = useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 640px)").matches);
  return (
    <details className="statement-fold" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="statement-fold-summary">Confirmer les revenus de ce mois</summary>
      {children}
    </details>
  );
}

function StatementHeader({ t, focus, onFocus, intro }: { t: CalendarMonth["totals"]; focus: Focus; onFocus: (f: Focus) => void; intro?: React.ReactNode }) {
  const reste = useTween(t.reste);
  const budget = t.income != null ? t.income - t.fixed - (t.savingsGoal ?? 0) - t.plannedScheduled : null;
  const used = budget && budget > 0 ? Math.min(1, t.variables / budget) : null;
  const negative = t.reste != null && t.reste < 0;
  return (
    <section aria-label="Relevé du mois" className="statement">
      <div className="statement-hero">
        <div className="min-w-0">
          <p className="statement-label">Reste à dépenser<InfoTip text="Revenus − charges fixes (payées et prévues) − épargne visée (celle du plan actif s'il existe) − dépenses variables − dépenses planifiées non payées. L'épargne réelle se mesure en fin de mois avec vos soldes." /></p>
          {reste.shown == null
            ? <p className="statement-figure is-unknown" aria-live="polite">Revenus à indiquer</p>
            : <p className={`statement-figure ${negative ? "text-negative" : ""}`} aria-live="polite"><Amount value={reste.shown} digits={0} subtle /></p>}
        </div>
        <div className="statement-perday">
          <p className="statement-label">Par jour</p>
          <p className="statement-perday-figure">{t.perDay == null ? "—" : <Amount value={t.perDay} digits={0} subtle />}</p>
          <p className="text-caption text-muted">{t.daysLeft != null ? `${t.daysLeft} jour${t.daysLeft > 1 ? "s" : ""} restant${t.daysLeft > 1 ? "s" : ""}` : "mois terminé"}</p>
        </div>
      </div>
      <div className="statement-equation" role="group" aria-label="Calcul du reste à dépenser">
        <Term id="revenus" label={t.incomeSource === "reçu" ? "Revenus reçus" : "Revenus"} value={t.income} focus={focus} onFocus={onFocus} sub={t.incomeSource ?? undefined} />
        <Term id="fixes" sign="−" label="Charges fixes" value={t.fixed} focus={focus} onFocus={onFocus} />
        <Term id="epargne" sign="−" label={t.savingsGoalSource === "plan" ? "Épargne visée · plan" : "Épargne visée"} value={t.savingsGoal} focus={focus} onFocus={onFocus} still
          sub={t.savingsGoalSource === "estimé" ? "d'après vos objectifs" : t.savingsGoalSource === "plan" ? "capacité d'épargne du mois selon le plan actif" : undefined} />
        <Term id="variables" sign="−" label="Variables" value={t.variables} focus={focus} onFocus={onFocus} />
        {t.plannedScheduled > 0 && <Term id="planifiees" sign="−" label="Planifiées" value={t.plannedScheduled} focus={focus} onFocus={onFocus} />}
      </div>
      <div className="statement-pace" role="meter" aria-label="Dépenses variables par rapport au disponible" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used == null ? undefined : Math.round(used * 100)}>
        {used != null && <div className={`h-full w-full origin-left ${PACE[t.pace]} transition-transform duration-300`} style={{ transform: `scaleX(${used})` }} />}
      </div>
      {intro && <IntroFold>{intro}</IntroFold>}
    </section>
  );
}
export default memo(StatementHeader);
