"use client";
// En-tête « relevé » du mois : le reste à dépenser (le chiffre que l'on vient chercher), le montant par jour,
// et l'équation qui y mène sur une seule ligne. Chaque terme met en évidence ses postes dans le calendrier.
// Mêmes chiffres dans Saisie et Plan › Ce mois (computeCalendarMonth) — aucun calcul ici.
import { memo, useState } from "react";
import PanelOwner from "@/components/couple/PanelOwner";
import { Rings, useRing } from "@/components/couple/Rings";
import Amount from "@/components/ui/Amount";
import type { CalendarMonth } from "@/lib/calendar/month";
import type { Owner } from "@/lib/couple/names";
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

/** Début de mois, sous l'équation : ouvert d'office, ou replié sur son titre. */
export type Intro = { title: string; open: boolean; node: React.ReactNode };
// Repliée sur mobile dans tous les cas (le premier écran montre le reste et la semaine)
function IntroFold({ title, open: initial, node }: Intro) {
  // décidé dès le premier rendu (rendu côté client, après les données) : aucun décalage de mise en page
  const [open, setOpen] = useState(() => initial && (typeof window === "undefined" || window.matchMedia("(min-width: 640px)").matches));
  return (
    <details className={`statement-fold ${initial ? "" : "is-folded"}`} open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="statement-fold-summary">{title}</summary>
      {node}
    </details>
  );
}

/** Compte à deux : revenus du mois de chaque prénom (null = rien de connu : on l'ajoute). */
export type PersonIncome = { owner: Owner; name: string; value: number | null; estimated: boolean };
function People({ people, onAdd }: { people: PersonIncome[]; onAdd?: (o: Owner) => void }) {
  const ring = useRing();
  return (
    <ul className="statement-people" aria-label="Revenus par prénom">
      {people.map((p) => <li key={p.owner ?? "both"}><Rings kind={ring(p.owner)} size={16} /><span>{p.name}</span>
        {p.value == null ? (onAdd && p.owner ? <button type="button" data-edit onClick={() => onAdd(p.owner)} aria-label={`Ajouter un revenu, ${p.name}`}>+ Revenu</button> : <span className="text-muted">—</span>)
          : <strong>{p.estimated && <span aria-label="environ">≈ </span>}<Amount value={p.value} digits={0} subtle /></strong>}</li>)}
    </ul>
  );
}

function StatementHeader({ t, focus, onFocus, intro, onIncome, people, onPerson }: { people?: PersonIncome[]; onPerson?: (o: Owner) => void; t: CalendarMonth["totals"]; focus: Focus; onFocus: (f: Focus) => void; intro?: Intro; /** ajouter un revenu (aucun n'est connu) */ onIncome?: () => void }) {
  const reste = useTween(t.reste);
  const budget = t.income != null ? t.income - t.fixed - (t.savingsGoal ?? 0) - t.plannedScheduled : null;
  const used = budget && budget > 0 ? Math.min(1, t.variables / budget) : null;
  const negative = t.reste != null && t.reste < 0;
  return (
    <section aria-label="Relevé du mois" className="hero on-navy"><div className="statement">
      <div className="statement-hero">
        <div className="min-w-0">
          <PanelOwner />
          <p className="statement-label">Reste à dépenser</p>
          {reste.shown == null
            ? <p className="statement-figure is-unknown" aria-live="polite">{onIncome ? <button type="button" className="underline decoration-1 underline-offset-4" onClick={onIncome}>Revenus à compléter</button> : "Revenus à compléter"}</p>
            : <p className={`statement-figure ${negative ? "text-negative" : ""}`} aria-live="polite"><Amount value={reste.shown} digits={0} subtle /></p>}
        </div>
        <div className="statement-perday">
          <p className="statement-label">Par jour</p>
          <p className="statement-perday-figure">{t.perDay == null ? "—" : <Amount value={t.perDay} digits={0} subtle />}</p>
          <p className="text-caption text-muted">{t.daysLeft != null ? `${t.daysLeft} jour${t.daysLeft > 1 ? "s" : ""} restant${t.daysLeft > 1 ? "s" : ""}` : "mois terminé"}</p>
        </div>
      </div>
      <div className="statement-equation" role="group" aria-label="Calcul du reste à dépenser">
        <Term id="revenus" label={t.incomeSource === "reçu" ? "Revenus reçus" : t.incomeSource === "estimé" ? "Revenus · estimés" : "Revenus"} value={t.income} focus={focus} onFocus={onFocus} sub={t.incomeSource ?? undefined} />
        <Term id="fixes" sign="−" label="Charges fixes" value={t.fixedKnown ? t.fixed : null} focus={focus} onFocus={onFocus} sub={t.fixedUsual > 0 ? "en partie estimées" : undefined} />
        <Term id="epargne" sign="−" label={t.savingsGoalSource === "plan" ? "Épargne visée · plan" : "Épargne visée"} value={t.savingsGoal} focus={focus} onFocus={onFocus} still
          sub={t.savingsGoalSource === "estimé" ? "d'après vos objectifs" : t.savingsGoalSource === "plan" ? "capacité d'épargne du mois selon le plan actif" : undefined} />
        <Term id="variables" sign="−" label="Variables" value={t.variables} focus={focus} onFocus={onFocus} />
        {t.plannedScheduled > 0 && <Term id="planifiees" sign="−" label="Planifiées" value={t.plannedScheduled} focus={focus} onFocus={onFocus} />}
      </div>
      {people && people.length > 0 && <People people={people} onAdd={onPerson} />}
      <div className="statement-pace" role="meter" aria-label="Dépenses variables par rapport au disponible" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used == null ? undefined : Math.round(used * 100)}>
        {used != null && <div className={`h-full w-full origin-left ${PACE[t.pace]} transition-transform duration-300`} style={{ transform: `scaleX(${used})` }} />}
      </div>
      {intro && <IntroFold key={intro.title} {...intro} />}
    </div></section>
  );
}
export default memo(StatementHeader);
