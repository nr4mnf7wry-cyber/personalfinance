"use client";

// Tableau des lignes fiscales : description, montant, traitement, source, statut.
// Chaque ligne se déplie : calcul → données d'entrée → paramètres (source, statut, date) .
import Masked from "@/components/ui/Masked";
import { useState } from "react";
import clsx from "clsx";
import { Money } from "@/components/BlurToggle";
import { STATUS_LABEL, type Line, type LineStatus } from "@/lib/taxEngine";

const STATUS_STYLE: Record<LineStatus, string> = {
  saisi: "bg-gray-100 text-gray-600", repris: "bg-info-soft text-info", calcule: "bg-positive-soft text-positive",
  estime: "bg-cream text-accent-strong", a_verifier: "bg-warning-soft text-warning", manquant: "bg-negative-soft text-negative", provisoire: "bg-warning-soft text-warning",
};
export function LineBadge({ status }: { status: LineStatus }) {
  return <span className={clsx("inline-block rounded px-1.5 py-0.5 text-caption whitespace-nowrap", STATUS_STYLE[status])}>{STATUS_LABEL[status]}</span>;
}

/** Nature d'un chiffre : Réel / Estimation / Provisoire / Scénario — séparés visuellement partout. */
export function KindBadge({ kind }: { kind: "reel" | "estimation" | "provisoire" | "scenario" }) {
  const s = { reel: "bg-gray-100 text-gray-700", estimation: "bg-cream text-accent-strong", provisoire: "bg-warning-soft text-warning", scenario: "bg-info-soft text-info" }[kind];
  const l = { reel: "Réel", estimation: "Estimation", provisoire: "Provisoire", scenario: "Scénario" }[kind];
  return <span className={clsx("inline-block rounded px-1.5 py-0.5 text-caption font-medium", s)}>{l}</span>;
}

const fmtVal = (v: number | string | null) => v == null ? <span className="text-muted">non renseigné</span> : typeof v === "string" ? <Masked text={v} /> : <span className="money tabular-nums">{new Intl.NumberFormat("fr-BE", { maximumFractionDigits: 2 }).format(v).replace("-", "−")}</span>;

export default function TaxLines({ lines, title, empty }: { lines: Line[]; title?: string; empty?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!lines.length) return empty ? <p className="text-small text-muted">{empty}</p> : null;
  return (
    <section className="min-w-0">
      {title && <h2 className="text-h3 text-ink mb-2">{title}</h2>}
      <ul className="divide-y divide-line border-y border-line">
        {lines.map((l) => {
          const isOpen = open === l.id;
          return (
            <li key={l.id}>
              <button type="button" onClick={() => setOpen(isOpen ? null : l.id)} aria-expanded={isOpen}
                className="w-full text-left grid grid-cols-[1fr_auto] sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_auto_auto] gap-x-4 gap-y-1 items-center py-2.5 hover:bg-gray-50 px-1">
                <span className="min-w-0">
                  <span className="text-small text-ink flex items-center gap-1.5"><span aria-hidden className={clsx("text-muted text-caption transition-transform", isOpen && "rotate-90")}>▸</span>{l.label}</span>
                  <span className="block text-caption text-muted sm:hidden"><Masked text={l.treatment} /></span>
                </span>
                <span className="hidden sm:block text-caption text-muted truncate"><Masked text={l.treatment} /></span>
                <span className="hidden sm:block"><LineBadge status={l.status} /></span>
                <span className="text-right tabular-nums text-small font-medium">
                  {l.amount == null ? <span className="text-muted font-normal">non calculé</span> : <Money value={l.amount} />}
                  <span className="sm:hidden block mt-0.5"><LineBadge status={l.status} /></span>
                </span>
              </button>
              {isOpen && (
                <div className="px-1 pb-3 pl-5 grid gap-3 sm:grid-cols-3 text-caption">
                  <div>
                    <p className="font-medium text-ink mb-0.5">Calcul</p>
                    <p className="text-muted"><Masked text={l.rule} /></p>
                    {l.note && <p className="text-warning mt-1"><Masked text={l.note} /></p>}
                  </div>
                  <div>
                    <p className="font-medium text-ink mb-0.5">Données d'entrée</p>
                    {l.inputs.length ? <ul className="space-y-0.5">{l.inputs.map((i, k) => <li key={k} className="text-muted">{i.label} : {fmtVal(i.value)} <span className="text-gray-400">· {i.source}</span></li>)}</ul> : <p className="text-muted">Source : {l.source}</p>}
                  </div>
                  <div>
                    <p className="font-medium text-ink mb-0.5">Paramètres</p>
                    {l.params.length ? (
                      <ul className="space-y-1">
                        {l.params.map((p) => (
                          <li key={p.key} className="text-muted">
                            {p.label} : <strong className="text-ink tabular-nums money">{p.value == null ? "inconnu" : new Intl.NumberFormat("fr-BE").format(p.value)}</strong>{" "}
                            <span className={clsx("rounded px-1", p.provisional ? "bg-warning-soft text-warning" : p.status === "checked" ? "bg-positive-soft text-positive" : "bg-warning-soft text-warning")}>{p.provisional ? "provisoire (année précédente)" : p.status === "checked" ? "vérifié" : "à vérifier"}</span>
                            <br />{p.sourceUrl ? <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{p.sourceLabel}</a> : p.sourceLabel}{p.checkedAt && ` · ${new Date(p.checkedAt).toLocaleDateString("fr-BE")}`}
                          </li>
                        ))}
                      </ul>
                    ) : <p className="text-muted">Aucun paramètre (montant saisi ou repris).</p>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
