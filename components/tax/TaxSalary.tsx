"use client";
// Fiscalité › Salaire : brut, ONSS, précompte et net mois par mois, avec rapprochement et statut de source.
import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { categorySuggestions, emptyLedger, estimateLine, GAP_CHECKLIST, KIND_LABEL, LINK_LABEL, linkedCategoryTotals, RECONCILE_TOLERANCE, salaryPersonOf, yearToDate,
  type Ledger, type MonthEstimate, type SalaryLine, type SourceBadge } from "@/lib/tax/salary";

const BADGE: Record<SourceBadge, string> = { "Saisie mensuelle": "bg-gray-100 text-gray-700", "Fiche de paie": "bg-positive-soft text-positive", Calculé: "bg-info-soft text-info", Estimé: "bg-cream text-accent-strong", Manuel: "bg-gray-100 text-gray-600" };
const Badge = ({ b }: { b: SourceBadge | null }) => (b ? <span className={`ml-1 rounded px-1 py-px text-[10px] font-medium whitespace-nowrap ${BADGE[b]}`}>{b}</span> : null);
const STATUS_CLS: Record<string, string> = { Réel: "text-positive", Estimé: "text-accent-strong", "À vérifier": "text-warning", Incomplet: "text-muted" };

export default function TaxSalary({ t, year }: { t: TaxSheet; year: number }) {
  const { ledger: raw, update, encryption, state } = t.salary;
  const ledger = raw ?? emptyLedger();
  const [open, setOpen] = useState<string | null>(null);
  const entries = t.snapshot.entriesAll as { year: number; month: number; group: string; category: string; amount: number }[];
  const revenueCats = useMemo(() => Array.from(new Set((t.snapshot.categories as any[]).filter((c) => c.group === "revenus").map((c) => c.name as string))), [t.snapshot.categories]);
  const persons = t.profile?.persons.length ?? 1;
  // Net perçu = la Saisie (source unique) : somme des catégories « salaire » de la personne pour le mois
  const netOf = (month: number, person: number) => {
    const xs = entries.filter((e) => e.year === year && e.month === month && e.group === "revenus" && salaryPersonOf(ledger, e.category) === person);
    return xs.length ? Math.round(xs.reduce((a, e) => a + e.amount, 0) * 100) / 100 : null;
  };
  const lines: SalaryLine[] = useMemo(() => ledger.lines.map((l) => (l.kind === "normal" ? { ...l, net: netOf(l.month, l.person) ?? l.net } : l)), [ledger, entries]); // eslint-disable-line react-hooks/exhaustive-deps
  const suggestions = useMemo(() => categorySuggestions((t.snapshot.categories as any[]).filter((c) => c.group !== "revenus"), ledger.categoryLinks), [t.snapshot.categories, ledger.categoryLinks]);
  const linkedTotals = useMemo(() => linkedCategoryTotals(entries, ledger.categoryLinks, year), [entries, ledger.categoryLinks, year]);
  if (!raw) return <p className="text-sm text-muted">Chargement…</p>;
  if (!encryption) return <p className="text-sm text-warning">Chiffrement non configuré : le salaire mensuel ne peut pas être enregistré (voir Paramètres › Fiscalité).</p>;

  const setLine = (id: string, patch: Partial<SalaryLine>) => update({ ...ledger, lines: ledger.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const missingScale = lines.map((l) => estimateLine(l, t.params, year)).find((e) => e.theoreticalMissing.length && e.line.kind === "normal");

  return (
    <div className="space-y-10">
      <section className="space-y-2" aria-label="Catégories de salaire">
        <h2 className="text-h3">Revenus suivis comme salaire</h2>
        <p className="text-small text-muted">Le net perçu vient de la Saisie ; le brut se saisit sous la ligne de revenu (« + Saisie »), prérempli depuis le mois précédent.</p>
        <div className="flex flex-wrap gap-3 text-sm">
          {revenueCats.map((c) => {
            const p = salaryPersonOf(ledger, c);
            return (
              <label key={c} className="flex items-center gap-2 card px-3 py-2">
                <span>{c}</span>
                <select value={p == null ? "" : String(p)} aria-label={`${c} : salaire de`} className="rounded border border-line bg-surface px-1 py-0.5 text-small"
                  onChange={(e) => {
                    const base = ledger.salaryCategories.length ? ledger.salaryCategories : revenueCats.filter((x) => salaryPersonOf(ledger, x) != null).map((x) => ({ category: x, person: salaryPersonOf(ledger, x)! }));
                    const rest = base.filter((x) => x.category !== c);
                    update({ ...ledger, salaryCategories: e.target.value === "" ? (rest.length ? rest : [{ category: "__aucune__", person: 0 }]) : [...rest, { category: c, person: Number(e.target.value) }] });
                  }}>
                  <option value="">Pas un salaire</option><option value="0">Salaire — vous</option>{persons > 1 && <option value="1">Salaire — partenaire</option>}
                </select>
              </label>
            );
          })}
        </div>
      </section>

      {Array.from({ length: persons }, (_, person) => <PersonTable key={person} person={person} lines={lines.filter((l) => l.person === person)} t={t} year={year} ledger={ledger} update={update} open={open} setOpen={setOpen} setLine={setLine} />)}

      {missingScale && (
        <p className="text-small text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2">
          Barème du précompte {year} non renseigné : le contrôle « précompte théorique » est indisponible ({missingScale.theoreticalMissing.length} paramètre{missingScale.theoreticalMissing.length > 1 ? "s" : ""}).
          L'estimation tirée du brut et du net reste affichée. <Link href="/parametres/fiscalite" className="underline">Renseigner les paramètres</Link>
        </p>
      )}

      <section className="space-y-3" aria-label="Catégories liées à la fiscalité">
        <h2 className="text-h3">Dépenses liées à la fiscalité</h2>
        {suggestions.map((s) => (
          <div key={s.category} className="card p-4 text-sm flex flex-wrap items-center justify-between gap-3">
            <p><strong>{s.category}</strong> — {s.question}</p>
            <div className="flex gap-2"><Button variant="primary" onClick={() => update({ ...ledger, categoryLinks: { ...ledger.categoryLinks, [s.category]: s.link } })}>Lier</Button>
              <Button onClick={() => update({ ...ledger, categoryLinks: { ...ledger.categoryLinks, [s.category]: "dismissed" } })}>Non</Button></div>
          </div>
        ))}
        {Object.keys(linkedTotals).length === 0 ? (suggestions.length === 0 && <p className="text-sm text-muted">Aucune catégorie liée.</p>) : (
          <ul className="card divide-y divide-line text-sm">
            {Object.entries(linkedTotals).map(([k, v]) => (
              <li key={k} className="px-4 py-3 flex flex-wrap justify-between gap-2">
                <span>{LINK_LABEL[k] ?? k} <span className="text-muted">({v.categories.join(", ")})</span> <span className="ml-1 rounded px-1 py-px text-[10px] font-medium bg-warning-soft text-warning">À vérifier</span></span>
                <span className="tabular-nums"><Amount value={v.amount} /> <span className="text-caption text-muted">Saisie mensuelle {year}</span></span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-caption text-muted">Montants indicatifs : les conditions (attestation, agrément, plafonds, âge de l'enfant) ne peuvent pas être vérifiées par l'application. Reportez-les dans le profil fiscal après contrôle.</p>
      </section>
      <p className="text-caption text-muted">{state === "saving" ? "Enregistrement…" : state === "saved" ? "Enregistré (chiffré)" : state === "error" ? "Échec de l'enregistrement" : ""}</p>
    </div>
  );
}

function PersonTable({ person, lines, t, year, ledger, update, open, setOpen, setLine }: { person: number; lines: SalaryLine[]; t: TaxSheet; year: number; ledger: Ledger; update: (l: Ledger) => void;
  open: string | null; setOpen: (id: string | null) => void; setLine: (id: string, p: Partial<SalaryLine>) => void }) {
  const ytd = useMemo(() => yearToDate(lines, t.params, year, person), [lines, t.params, year, person]);
  const est = [...ytd.estimates].sort((a, b) => a.line.month - b.line.month);
  const f = ledger.form28110[String(person)] ?? { gross: null, onss: null, withholding: null };
  const setForm = (p: Partial<typeof f>) => update({ ...ledger, form28110: { ...ledger.form28110, [String(person)]: { ...f, ...p } } });
  return (
    <section className="space-y-3" aria-label={person === 0 ? "Salaire — vous" : "Salaire — partenaire"}>
      <h2 className="text-h3">Salaire {person === 0 ? "" : "— partenaire "}{year}</h2>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
        <div><dt className="text-caption text-muted">Brut cumulé</dt><dd className="tabular-nums font-medium"><Amount value={ytd.gross} digits={0} /></dd></div>
        <div><dt className="text-caption text-muted">ONSS</dt><dd className="tabular-nums font-medium">{ytd.onss == null ? "—" : <Amount value={ytd.onss} digits={0} />}</dd></div>
        <div><dt className="text-caption text-muted">Précompte compté comme payé</dt><dd className="tabular-nums font-medium"><Amount value={ytd.withholdingPaid} digits={0} /></dd></div>
        <div><dt className="text-caption text-muted">{t.result && t.result.ipp.result < 0 ? "Remboursement estimé" : "Supplément estimé"}</dt><dd className="tabular-nums font-medium">{t.result ? <Amount value={Math.abs(t.result.ipp.result)} digits={0} /> : "—"}</dd></div>
      </dl>
      {ytd.unconfirmed > 0 && <p className="text-small text-muted">{ytd.unconfirmed} mois avec un précompte seulement estimé : non compté dans les impôts payés tant que vous ne l'avez pas confirmé ou remplacé par la fiche de paie.</p>}
      {est.length === 0 ? <p className="text-sm text-muted">Aucun mois saisi. Indiquez le brut sous votre salaire dans « + Saisie ».</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <caption className="sr-only">Salaire mois par mois</caption>
            <thead><tr className="text-caption text-muted text-left">{["Mois", "Brut", "ONSS", "Précompte", "Net", "Statut", "Écart"].map((h, i) => <th key={h} scope="col" className={`py-2 font-medium ${i > 0 && i < 5 || i === 6 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {est.map((e) => (
                <Fragment key={e.line.id}>
                  <tr>
                    <td className="py-2"><button type="button" aria-expanded={open === e.line.id} onClick={() => setOpen(open === e.line.id ? null : e.line.id)} className="underline-offset-2 hover:underline text-left">{MONTH_SHORT[e.line.month - 1]}{e.line.kind !== "normal" && <span className="text-caption text-muted"> · {KIND_LABEL[e.line.kind]}</span>}</button></td>
                    <td className="text-right tabular-nums">{e.line.gross == null ? "—" : <Amount value={e.line.gross} />}<Badge b={e.line.gross == null ? null : e.line.payslip ? "Fiche de paie" : "Saisie mensuelle"} /></td>
                    <td className="text-right tabular-nums">{e.onss == null ? "—" : <Amount value={e.onss} />}<Badge b={e.onssBadge} /></td>
                    <td className="text-right tabular-nums">{e.withholding == null ? "—" : <Amount value={e.withholding} />}<Badge b={e.withholdingBadge} /></td>
                    <td className="text-right tabular-nums">{e.line.net == null ? "—" : <Amount value={e.line.net} />}</td>
                    <td className={STATUS_CLS[e.status]}>{e.status}</td>
                    <td className={`text-right tabular-nums ${e.unexplained ? "text-warning font-medium" : "text-muted"}`}>{e.gap == null ? "—" : <Amount value={e.gap} />}</td>
                  </tr>
                  {open === e.line.id && <tr><td colSpan={7} className="bg-gray-50/60 px-3 py-3"><MonthDetail e={e} onChange={(p) => setLine(e.line.id, p)} /></td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Fin d'année : comparer avec la fiche 281.10</summary>
        <div className="mt-3 grid sm:grid-cols-3 gap-3">
          <CurrencyInput label="Rémunérations (fiche 281.10)" value={f.gross} onChange={(v) => setForm({ gross: v })} />
          <CurrencyInput label="Cotisations ONSS (fiche)" value={f.onss} onChange={(v) => setForm({ onss: v })} />
          <CurrencyInput label="Précompte retenu (fiche)" value={f.withholding} onChange={(v) => setForm({ withholding: v })} />
        </div>
        {(f.gross != null || f.withholding != null) && (
          <ul className="mt-2 text-small space-y-1">
            {f.gross != null && <li>Rémunérations : fiche <Amount value={f.gross} /> · cumul mensuel <Amount value={ytd.gross} /> · écart <Amount value={f.gross - ytd.gross} /></li>}
            {f.onss != null && ytd.onss != null && <li>ONSS : fiche <Amount value={f.onss} /> · cumul <Amount value={ytd.onss} /> · écart <Amount value={f.onss - ytd.onss} /></li>}
            {f.withholding != null && <li>Précompte : fiche <Amount value={f.withholding} /> · compté comme payé <Amount value={ytd.withholdingPaid} /> · écart <Amount value={f.withholding - ytd.withholdingPaid} /></li>}
          </ul>
        )}
      </details>
    </section>
  );
}

function MonthDetail({ e, onChange }: { e: MonthEstimate; onChange: (p: Partial<SalaryLine>) => void }) {
  const ps = e.line.payslip ?? { onss: null, withholding: null, csss: null, otherDeductions: null, netAllowances: null, benefitsInKind: null };
  const set = (p: Partial<typeof ps>) => onChange({ payslip: { ...ps, ...p } });
  return (
    <div className="space-y-3 text-small">
      {e.notes.length > 0 && <ul className="text-muted list-disc pl-5">{e.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      {e.unexplained && (
        <div className="rounded-md border border-warning-line bg-warning-soft px-3 py-2">
          <p className="font-medium text-warning">Écart non expliqué : <Amount value={e.gap!} /> (tolérance {RECONCILE_TOLERANCE} €). Il n'est pas compté dans les impôts payés.</p>
          <p className="mt-1">Causes fréquentes à vérifier sur la fiche de paie :</p>
          <ul className="list-disc pl-5">{GAP_CHECKLIST.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      )}
      {e.theoretical != null && <p>Précompte théorique (formule-clé, paramètres {e.line.month ? "de l'année" : ""}) : <Amount value={e.theoretical} /> <Badge b="Calculé" /></p>}
      <p className="font-medium">Fiche de paie (facultatif) — remplace l'estimation, statut « Réel » :</p>
      <div className="grid sm:grid-cols-3 gap-3">
        <CurrencyInput label="ONSS retenue" value={ps.onss} onChange={(v) => set({ onss: v })} />
        <CurrencyInput label="Précompte professionnel" value={ps.withholding} onChange={(v) => set({ withholding: v })} />
        <CurrencyInput label="Cotisation spéciale (CSSS)" value={ps.csss} onChange={(v) => set({ csss: v })} />
        <CurrencyInput label="Autres retenues personnelles" value={ps.otherDeductions} onChange={(v) => set({ otherDeductions: v })} />
        <CurrencyInput label="Indemnités nettes" value={ps.netAllowances} onChange={(v) => set({ netAllowances: v })} />
        <CurrencyInput label="Avantages de toute nature" value={ps.benefitsInKind} onChange={(v) => set({ benefitsInKind: v })} />
      </div>
      {e.withholdingBadge === "Estimé" && (
        <label className="flex items-center gap-2"><input type="checkbox" checked={e.line.useEstimate} onChange={(ev) => onChange({ useEstimate: ev.target.checked })} />
          Compter cette estimation comme précompte payé{e.includesCsss ? " (elle inclut la CSSS)" : ""}</label>
      )}
      <Button variant="ghost" onClick={() => onChange({ payslip: null })}>Effacer la fiche de paie</Button>
    </div>
  );
}
