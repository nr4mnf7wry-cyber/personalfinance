"use client";
// Impôts › Salaire : du brut au net. Un mois en une barre, l'année en un tableau (salaire, 13e mois, pécule), et ce qui a été
// retenu face à l'impôt estimé. Chaque ligne ouvre son calcul. Strictement personnel : jamais dans la fiche du couple.
import { useEffect, useState } from "react";
import { emptyPay, type PayView } from "@/components/tax/usePay";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { useConfirm } from "@/components/ui/Dialog";
import Signed from "@/components/ui/Signed";
import { getJson } from "@/lib/api";
import { MONTH_SHORT } from "@/lib/budget/categories";
import type { Pay, PayKind } from "@/lib/tax/net";
import { emptyEmployee, type TaxProfile } from "@/lib/tax/profile";
import type { Ledger, PaySetup } from "@/lib/tax/salarySchema";

export const PAY_LABEL: Record<PayKind, string> = { salaire: "Salaire", treizieme: "13e mois", pecule: "Double pécule" };
export type OpenPay = (what: PayKind | "votre-salaire", person: number) => void;
const copy = (p: TaxProfile): TaxProfile => JSON.parse(JSON.stringify(p));

/** Enregistre « Votre salaire » d'une personne (salariée dès qu'un brut est donné). */
export function savePay(t: TaxSheet, person: number, patch: Partial<PaySetup>) {
  const l = t.salary.ledger; if (!l || !t.profile) return;
  if (!t.profile.persons[person]?.employee) { const p = copy(t.profile); p.persons[person].employee = emptyEmployee(); t.setProfile(p); }
  const key = String(person); t.salary.update({ ...l, pay: { ...l.pay, [key]: { ...emptyPay(null), ...l.pay?.[key], ...patch } } });
}

/** Un mois : la barre du brut, partagée entre net, précompte et cotisations. */
export function PayBar({ pay }: { pay: Pay }) {
  const parts = [{ k: "net", label: "Net", v: pay.net }, { k: "tax", label: "Précompte", v: pay.withholding }, { k: "ssc", label: "Cotisations", v: pay.onss + pay.csss }];
  const all = parts.reduce((a, p) => a + Math.max(0, p.v), 0) || 1;
  return (
    <div className="pay-bar">
      <div className="pay-track" aria-hidden="true">{parts.map((p) => <span key={p.k} className={`is-${p.k}`} style={{ flexGrow: Math.max(0, p.v) / all }} />)}</div>
      <dl>{parts.map((p) => <div key={p.k}><dt><i className={`is-${p.k}`} aria-hidden="true" />{p.label}</dt><dd><Amount value={p.v} digits={0} /></dd></div>)}</dl>
    </div>
  );
}

function PayYearTable({ v, year, open }: { v: PayView; year: number; open: OpenPay }) {
  const y = v.year!; const gap = (k: PayKind) => v.settled?.find((s) => s.kind === k); const sum = v.settled && { due: v.settled.reduce((a, s) => a + s.due, 0), gap: v.settled.reduce((a, s) => a + s.gap, 0) };
  const row = (r: { gross: number; onss: number; csss: number; withholding: number; net: number }, s?: { due: number; gap: number } | null) => <>
    <td><Amount value={r.gross} digits={0} /></td><td className="pay-wide"><Amount value={r.onss + r.csss} digits={0} /></td><td className="pay-wide"><Amount value={r.withholding} digits={0} /></td><td><Amount value={r.net} digits={0} /></td>
    {v.settled && <><td className="pay-wide">{s && <Amount value={s.due} digits={0} />}</td><td>{s && <Signed value={s.gap} />}</td></>}
  </>;
  return (
    <table className="pay-table">
      <caption className="sr-only">Salaire {year} : du brut au net</caption>
      <thead><tr><th scope="col">{year}</th><th scope="col">Brut</th><th scope="col" className="pay-wide">Cotisations</th><th scope="col" className="pay-wide">Précompte</th><th scope="col">Net</th>{v.settled && <><th scope="col" className="pay-wide">Impôt estimé</th><th scope="col">Écart</th></>}</tr></thead>
      <tbody>{y.rows.map((r) => <tr key={r.kind}><th scope="row"><button type="button" onClick={() => open(r.kind, v.person)}>{PAY_LABEL[r.kind]}{r.count > 1 && <small> × {r.count}</small>}</button></th>{row(r, gap(r.kind))}</tr>)}</tbody>
      {y.rows.length > 1 && <tfoot><tr><th scope="row">Total</th>{row(y.total, sum)}</tr></tfoot>}
    </table>
  );
}

/** Rien encore : un champ, puis le calcul. Propose ce qui est déjà connu (l'an passé, le dernier brut saisi). */
function PayStart({ v, t, year, open }: { v: PayView; t: TaxSheet; year: number; open: OpenPay }) {
  const [gross, setGross] = useState<number | null>(null); const [past, setPast] = useState<Ledger | null>(null);
  useEffect(() => { let on = true; getJson<{ ledger: Ledger | null }>(`/api/salary?annee=${year - 1}`).then((d) => { if (on) setPast(d?.ledger ?? null); }, () => {}); return () => { on = false; }; }, [year]);
  const lastOf = (l?: Ledger | null) => (l?.lines ?? []).filter((x) => x.person === v.person && x.kind === "normal" && x.gross != null).sort((a, b) => b.month - a.month)[0];
  const here = lastOf(t.salary.ledger), before = past?.pay?.[String(v.person)], old = lastOf(past);
  const take = here ? { text: <>{MONTH_SHORT[here.month - 1]} : <Amount value={here.gross!} digits={0} /></>, pay: { gross: here.gross } } : before?.gross != null ? { text: <>{year - 1} : <Amount value={before.gross} digits={0} /></>, pay: before } : old ? { text: <>{MONTH_SHORT[old.month - 1]} {year - 1} : <Amount value={old.gross!} digits={0} /></>, pay: { gross: old.gross } } : null;
  const go = (p: Partial<PaySetup>) => { savePay(t, v.person, p); open("votre-salaire", v.person); };
  return (
    <form className="pay-start" onSubmit={(e) => { e.preventDefault(); if (gross) go({ gross }); }}>
      <CurrencyInput label="Brut par mois" value={gross} onChange={setGross} quiet min={1} className="w-44" />
      <Button type="submit" variant="primary" size="md" disabled={!gross}>Calculer le net</Button>
      {take && <Button variant="ghost" size="md" onClick={() => go(take.pay)}>Reprendre {take.text}</Button>}
    </form>
  );
}

export default function PaySection({ views, t, year, open }: { views: PayView[]; t: TaxSheet; year: number; open: OpenPay }) {
  const confirm = useConfirm(); if (!views.length || !t.encryption) return null;
  async function takeCalc(v: PayView) {
    if (!(await confirm({ title: "Utiliser ce calcul pour la fiche ?", message: "Le brut, l'ONSS et le précompte saisis dans le profil fiscal sont effacés et remplacés par le calcul.", confirmLabel: "Utiliser le calcul" }))) return;
    const p = copy(t.profile!); const e = p.persons[v.person].employee!; e.grossTaxable = null; e.socialContrib = null; e.withholding = null; e.csssWithheld = null; e.monthsCovered = null; t.setProfile(p);
  }
  return (<>{views.map((v) => (
    <section key={v.person} aria-label={v.name ? `Salaire de ${v.name}` : "Salaire"} className="pay">
      <div className="pay-head"><h2 className="text-h2 text-ink">Salaire{v.name && <span className="text-muted font-normal"> · {v.name}</span>}</h2>
        {v.setup?.gross != null && <button type="button" className="text-small underline underline-offset-2 hover:text-ink" onClick={() => open("votre-salaire", v.person)}>Modifier</button>}</div>
      {v.setup?.gross == null ? <PayStart v={v} t={t} year={year} open={open} /> : !v.year || !v.month ? <p className="text-small text-warning">{v.missing.length} paramètre{v.missing.length > 1 ? "s" : ""} {year} manquant{v.missing.length > 1 ? "s" : ""} pour calculer le net</p> : (<>
        <button type="button" className="pay-month" onClick={() => open("salaire", v.person)} aria-label={`${Math.round(v.month.gross)} euros brut par mois, ${Math.round(v.month.net)} euros net : voir le calcul`}>
          <span className="pay-figs"><span><small>Brut par mois</small><Amount value={v.month.gross} digits={0} /></span><span className="is-net"><small>Net par mois</small><Amount value={v.month.net} digits={0} /></span></span>
          <PayBar pay={v.month} />
        </button>
        <PayYearTable v={v} year={year} open={open} />
        {v.manual && <p className="text-small text-warning">La fiche garde les montants de votre profil. <button type="button" className="underline underline-offset-2" onClick={() => takeCalc(v)}>Utiliser ce calcul</button></p>}
      </>)}
    </section>))}</>);
}
