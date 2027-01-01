"use client";
// Patrimoine › Fiscalité — une seule page, compréhensible en moins de 10 secondes, sans défilement sur ordinateur :
//  1. trois chiffres : impôt estimé, déjà payé, remboursement attendu / supplément à payer (le plus grand) ;
//  2. le salaire, du brut au net (sa propre fiche seulement) ;
//  3. une cascade du brut au résultat — chaque barre ouvre le détail dans un tiroir ;
//  4. au plus 3 opportunités (économie + échéance), les autres dans un tiroir ;
//  5. les informations manquantes, avec un lien direct ;
//  6. la mention « Estimation » est toujours à côté du chiffre principal.
// Le moteur et les paramètres sont inchangés (lib/tax/engine.ts) ; le profil fiscal est dans Paramètres › Profil fiscal.
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import PaySection, { type OpenPay } from "@/components/tax/PaySection";
import TaxAsk, { useTaxConsent } from "@/components/tax/TaxAsk";
import { Detail } from "@/components/tax/TaxDetail";
import TaxLines, { KindBadge } from "@/components/tax/TaxLines";
import { OpportunityCard } from "@/components/tax/TaxOpportunities";
import { isUnknown, noScale } from "@/components/tax/taxState";
import { usePay } from "@/components/tax/usePay";
import { useTaxSheet, type TaxSheet as Sheet } from "@/components/tax/useTaxSheet";
import Amount from "@/components/ui/Amount";
import Drawer from "@/components/ui/Drawer";
import { fieldBase } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import Statement, { type StatementStatus } from "@/components/ui/Statement";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { taxShared, useCouple } from "@/lib/couple/client";
import { downloadCsv } from "@/lib/csv";
import { useTaxYear } from "@/lib/hooks/useTaxYear";
import type { TaxResult } from "@/lib/tax/engine";
import type { Opportunity } from "@/lib/tax/opportunities";
import { completeness } from "@/lib/tax/profile";

const CoupleSheet = dynamic(() => import("@/components/tax/CoupleSheet"), { loading: () => <PageSkeleton rows={6} /> });
const PayDrawer = dynamic(() => import("@/components/tax/PayDrawer"));
const TaxBrackets = dynamic(() => import("@/components/tax/TaxBrackets"));
const TaxOpportunities = dynamic(() => import("@/components/tax/TaxOpportunities"), { loading: () => <PageSkeleton rows={3} /> });
const TaxYearView = dynamic(() => import("@/components/tax/TaxYearView"), { loading: () => <PageSkeleton rows={3} /> });

export type DetailKey = "revenus" | "frais" | "deductions" | "calcul" | "placements" | "autres" | "paye" | "opportunites";
const PAY_KEYS = ["votre-salaire", "salaire", "treizieme", "pecule"] as const;
export const DETAIL_TITLE: Record<DetailKey, string> = { revenus: "Revenus et cotisations", frais: "Frais et déductions (avant l'impôt)", deductions: "Déductions et réductions", calcul: "Calcul de l'impôt", placements: "Revenus de placements",
  autres: "Additionnels et autres taxes", paye: "Déjà payé (précomptes et versements)", opportunites: "Toutes les opportunités" };
// Barre de la cascade (étape du moteur) → détail ouvert
const STEP_DETAIL: Record<string, DetailKey> = { "Revenus bruts": "revenus", "Cotisations sociales": "revenus", "Frais et déductions": "frais", "Revenu imposable": "revenus",
  "Impôt selon le barème": "calcul", "Quotité exemptée": "calcul", "Réductions d'impôt": "deductions", "Revenus distincts": "placements", "Additionnels communaux": "autres",
  "Précomptes et versements": "paye", Supplément: "calcul", Remboursement: "calcul" };

/** Compte à deux, impôts partagés : la fiche du couple ou d'un prénom ; sinon la sienne, comme pour un compte seul. */
export default function TaxSheet() {
  const { view, me } = useCouple(); const { ready } = useTaxPage();
  if (!ready) return <div className="rise space-y-8"><PageHeader title="Impôts" /><PageSkeleton rows={6} /></div>; // l'année à ouvrir n'est pas encore connue
  return taxShared() && view !== me ? <CoupleSheet /> : <OwnSheet />;
}

/** Année et détail affichés : dans l'adresse. */
export function useTaxPage() {
  const router = useRouter();
  const sp = useSearchParams() ?? new URLSearchParams();
  const now = new Date().getFullYear();
  const known = useTaxYear(Number(sp.get("annee")) || null); const year = known ?? now; const asked = sp.get("detail");
  const pay = PAY_KEYS.find((k) => k === asked) ?? null; const detail = asked && asked in DETAIL_TITLE ? (asked as DetailKey) : null;
  const go = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v == null) q.delete(k); else q.set(k, v); }
    router.replace(`/patrimoine/fiscalite${q.toString() ? `?${q}` : ""}`, { scroll: false });
  };
  return { router, sp, now, year, ready: known != null, detail, pay, payFor: Number(sp.get("personne")) || 0, go };
}

/** Années proposées : celle-ci, la précédente et celles des paramètres fiscaux. */
export const taxYears = (now: number, params: { incomeYear?: number }[] | null) => Array.from(new Set([now, now - 1, ...(params ?? []).map((p) => p.incomeYear ?? now)])).filter((y) => y >= 2025).sort((a, b) => b - a);

function OwnSheet() {
  const { router, sp, now, year, detail, pay, payFor, go } = useTaxPage(); const consent = useTaxConsent();
  // Anciennes adresses (?vue=…) : profil et salaire → Paramètres ; les autres vues → détail en tiroir
  useEffect(() => {
    const v = sp.get("vue"); if (!v) return;
    if (v === "profil" || v === "salaire") { router.replace(`/parametres/profil-fiscal?annee=${year}${sp.get("etape") ? `&etape=${sp.get("etape")}` : ""}${v === "salaire" ? "#salaire" : ""}`); return; }
    const map: Record<string, DetailKey> = { revenus: "revenus", deductions: "deductions", placements: "placements", autres: "autres", opportunites: "opportunites" };
    go({ vue: null, etape: null, detail: map[v] ?? null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const t = useTaxSheet(year);
  const years = useMemo(() => taxYears(now, t.params), [t.params, now]);
  const pays = usePay(t, year); const openPay: OpenPay = (what, person) => go({ detail: what, personne: person ? String(person) : null });
  // Le salaire manque en un seul point (brut, ONSS et précompte ne se remplissent plus un par un) ; ce que le calcul donne ne manque plus
  const missing = !t.counted ? [] : [
    ...pays.filter((v) => v.setup?.gross == null && !v.manual && !(t.linked.has(`p${v.person}.gross`) && t.linked.has(`p${v.person}.withholding`))).map((v) => ({ key: `pay${v.person}`, label: v.name ? `Salaire de ${v.name}` : "Salaire", onClick: () => openPay("votre-salaire", v.person) })),
    ...pays.filter((v) => v.setup?.gross != null && (v.setup.thirteenth == null || v.setup.holiday == null)).map((v) => ({ key: `extra${v.person}`, label: `${[v.setup!.thirteenth == null && "13e mois", v.setup!.holiday == null && "Pécule de vacances"].filter(Boolean).join(" et ")}${v.name ? ` de ${v.name}` : ""}`, onClick: () => openPay("votre-salaire", v.person) })),
    ...completeness(t.counted).missing.filter((m) => { const [, k, i] = m.key.match(/^(gross|wht|ssc)(\d)$/) ?? []; return !k || (pays.find((v) => v.person === Number(i))?.manual && !t.linked.has(`p${i}.${k === "wht" ? "withholding" : k}`)); }).map((m) => ({ key: m.key, label: m.label, href: `/parametres/profil-fiscal?annee=${year}&etape=${m.step}` })),
  ];

  return (
    <div className="rise space-y-8">
      <PageHeader title="Impôts"
        menu={taxMenu(year, t.result, consent)}>
        <select aria-label="Année de revenus" className={`${fieldBase} px-3 py-2`} value={year} onChange={(e) => go({ annee: e.target.value })}>
          {years.map((y) => <option key={y} value={y}>Revenus {y}</option>)}
        </select>
      </PageHeader>
      <TaxAsk />
      {t.error ? <ErrorState message={t.error} onRetry={t.refresh} />
        : t.loading || !t.result || !t.counted ? <PageSkeleton rows={6} />
        : <SheetBody r={t.result} year={year} open={(d) => go({ detail: d })} opportunities={t.opportunities as Opp[]} encryption={t.encryption} calculating={t.calculating}
            missing={missing}><PaySection views={pays} t={t} year={year} open={openPay} /></SheetBody>}
      <Drawer open={!!detail && !!t.result} title={detail ? DETAIL_TITLE[detail] : ""} onClose={() => go({ detail: null })}>
        {detail && t.result && <DetailBody r={t.result} year={year} k={detail} own={t} opportunities={t.opportunities as Opp[]} />}
      </Drawer>
      {pay && <PayDrawer what={pay} v={pays.find((v) => v.person === payFor)} t={t} year={year} onClose={() => go({ detail: null, personne: null })} />}
    </div>
  );
}

export type Opp = Opportunity & { userStatus?: string | null };
export const taxMenu = (year: number, r: TaxResult | null, consent: ReturnType<typeof useTaxConsent>) => [{ label: "Profil fiscal", href: `/parametres/profil-fiscal?annee=${year}` },
  { label: "Exporter la fiche (CSV)", onClick: () => { if (r) exportSheet(r, year); } }, { label: "Paramètres fiscaux et sources", href: "/parametres/fiscalite" }, ...(consent.state === "both" ? [{ label: "Ne plus partager mes impôts", onClick: () => { consent.withdraw(); } }] : [])];
function exportSheet(r: TaxResult, year: number) {
  const rows: (string | number)[][] = [["Section", "Ligne", "Montant (EUR)", "Statut", "Traitement", "Source"]];
  r.lines.forEach((l) => rows.push([l.section, l.label, l.amount == null ? "" : l.amount.toFixed(2), l.status, l.treatment, l.source]));
  rows.push(["", "Estimation pour préparer la déclaration — pas un avis fiscal", "", "", "", ""]);
  downloadCsv(`fiche-fiscale-revenus-${year}.csv`, rows);
}

/** La fiche : résultat, cascade, à gagner, à compléter. La même pour une personne et pour le couple (`children` : salaire, ou choix du calcul à deux). */
export function SheetBody({ r, year, open, opportunities, encryption = true, calculating = false, missing, status = [], children }: { r: TaxResult; year: number; open: (d: DetailKey) => void; opportunities: Opp[]; encryption?: boolean; calculating?: boolean;
  /** sans lien ni action : à remplir par l'autre personne */ missing: { key: string; label: string; href?: string; onClick?: () => void }[]; status?: StatementStatus[]; children?: React.ReactNode }) {
  const refund = r.ipp.result < 0; const noIncome = isUnknown(r), waiting = noScale(r);
  // Sans revenus connus : seulement les gains déjà chiffrés (plus-values), pas de « rien de plus à gagner »
  const opps = opportunities.filter((o) => !o.userStatus && o.status !== "used" && (!noIncome || (o.saving ?? 0) > 0));
  return (
    <div className="space-y-6">
      {!encryption && <p className="text-small text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2">Chiffrement non configuré</p>}
      {/* 1. Trois chiffres : le résultat en chiffre principal, l'impôt estimé et le déjà payé en appui */}
      <Statement label={noIncome ? "Résultat de l'impôt" : refund ? "Remboursement attendu" : "Supplément à payer"} value={noIncome ? null : Math.abs(r.ipp.result)} tone={refund ? "positive" : undefined}
        unknown={waiting ? `Barème ${year} pas encore publié` : "Profil à compléter"}
        status={[...status, ...(noIncome ? [] : r.toCheck > 0 ? [{ tone: "muted" as const, text: `${r.toCheck} paramètre${r.toCheck > 1 ? "s" : ""} à vérifier`, href: "/parametres/fiscalite" }] : [])]}
        aside={noIncome ? undefined : [{ label: "Impôt estimé", value: r.ipp.total }, { label: "Déjà payé", value: r.ipp.credits }]}
        explain={waiting ? undefined : <span className="inline-flex items-center gap-2"><KindBadge kind={r.provisional ? "provisoire" : "estimation"} />{!r.complete && <span className="text-warning">incomplète</span>}{calculating && <span role="status">calcul…</span>}</span>} />
      {children}

      <div className={noIncome ? "max-w-2xl" : "grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-6 items-start"}>
        {/* 2. Cascade */}
        {!noIncome && <Cascade r={r} open={open} />}
        <div className="space-y-6">
          {/* 3. Opportunités (3 au plus) */}
          {(!noIncome || opps.length > 0) && <section aria-label="À gagner" className="space-y-2">
            <div className="flex items-baseline justify-between"><h2 className="text-h2 text-ink">À gagner</h2>
              {opps.length > 3 && <button type="button" className="text-small underline" onClick={() => open("opportunites")}>Voir les {opps.length}</button>}</div>
            {opps.length === 0 ? <p className="text-small text-muted">—</p> : (
              <div className="grid gap-2">{opps.slice(0, 3).map((o) => <OpportunityCard key={o.key} o={o} compact />)}</div>
            )}
          </section>}
          {/* 4. Informations manquantes */}
          <section aria-label="À compléter" className="space-y-2">
            <h2 className="text-h2 text-ink">À compléter {missing.length + r.missingParams.length > 0 && <span className="text-muted font-normal">· {missing.length + r.missingParams.length}</span>}</h2>
            {missing.length === 0 && r.missingParams.length === 0 ? <p className="text-small text-muted">—</p> : (
              <ul className="text-small divide-y divide-line border-y border-line">
                {missing.slice(0, 5).map((m) => { const x = <><span aria-hidden="true" className="mt-1 h-3 w-3 rounded-sm border border-gray-400 shrink-0" /><span className="text-ink">{m.label}</span></>;
                  return <li key={m.key}>{m.onClick ? <button type="button" className="w-full text-left flex items-start gap-2 px-3 py-2 hover:bg-gray-50" onClick={m.onClick}>{x}</button> : m.href ? <Link className="flex items-start gap-2 px-3 py-2 hover:bg-gray-50" href={m.href}>{x}</Link> : <span className="flex items-start gap-2 px-3 py-2">{x}</span>}</li>; })}
                {missing.length > 5 && <li><Link className="block px-3 py-2 text-muted hover:bg-gray-50" href={`/parametres/profil-fiscal?annee=${year}`}>+ {missing.length - 5} autres</Link></li>}
                {r.missingParams.length > 0 && <li><Link className="flex items-start gap-2 px-3 py-2 hover:bg-gray-50" href="/parametres/fiscalite"><span aria-hidden="true" className="mt-1 h-3 w-3 rounded-sm border border-gray-400 shrink-0" />
                  <span><span className="text-ink">{r.missingParams.length > 1 ? `${r.missingParams.length} paramètres fiscaux ${year} manquants` : `1 paramètre fiscal ${year} manquant`}</span></span></Link></li>}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

// Cascade : barres horizontales (une par étape du moteur), décalées comme un pont ; clic = détail
function Cascade({ r, open }: { r: TaxResult; open: (d: DetailKey) => void }) {
  const steps = r.waterfall.filter((s) => !(s.kind === "plus" || s.kind === "minus") || Math.abs(s.value) >= 0.5);
  const max = Math.max(1, ...steps.map((s) => Math.abs(s.value)), r.grossIncome);
  // deux ponts : du brut au revenu imposable, puis de l'impôt au résultat
  let run = 0;
  const rows = steps.map((s) => {
    let from: number, to: number;
    if (s.kind === "start" || s.kind === "subtotal" || s.kind === "end") { from = Math.min(0, s.value); to = Math.max(0, s.value); run = s.value; }
    else { const a = run; run += s.value; from = Math.min(a, run); to = Math.max(a, run); }
    return { ...s, from, to };
  });
  const lo = Math.min(0, ...rows.map((x) => x.from)); const span = Math.max(max, Math.max(...rows.map((x) => x.to)) - lo);
  const color = (k: string, v: number) => (k === "minus" ? "bg-positive/70" : k === "plus" ? "bg-negative/70" : k === "end" ? (v < 0 ? "bg-positive" : "bg-ink") : "bg-gray-400");
  return (
    <section aria-label="Du revenu brut au résultat" className="space-y-1">
      <h2 className="text-h2 text-ink mb-3">Du brut au résultat</h2>
      <ol className="space-y-1">
        {rows.map((s, i) => (
          <li key={i} className={s.label === "Impôt selon le barème" ? "pt-2 mt-1 border-t border-line" : ""}>
            <button type="button" onClick={() => open(STEP_DETAIL[s.label] ?? "calcul")} className="w-full grid grid-cols-[minmax(0,8.5rem)_minmax(3rem,1fr)_5.5rem] sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_6.5rem] items-center gap-2 sm:gap-3 text-small rounded px-1 py-1 hover:bg-gray-50 text-left"
              aria-label={`${s.label} : ${Math.round(s.value)} euros — voir le détail`}>
              <span className={`truncate ${s.kind === "subtotal" || s.kind === "end" ? "font-medium text-ink" : "text-muted"}`}>{s.label}</span>
              <span className="relative h-3" aria-hidden="true">
                <span className={`absolute inset-y-0 rounded-sm ${color(s.kind, s.value)}`} style={{ left: `${((s.from - lo) / span) * 100}%`, width: `max(3px, ${((s.to - s.from) / span) * 100}%)` }} />
              </span>
              <span className={`tabular-nums text-right ${s.kind === "end" ? "font-semibold" : ""}`}>{s.kind === "minus" ? "−" : s.kind === "plus" ? "+" : ""}<Amount value={Math.abs(s.value)} digits={0} /></span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** `own` : sa propre fiche (intérêts à saisir, opportunités à cocher) ; absente pour le couple et pour l'autre personne. */
export function DetailBody({ r, year, k, own, opportunities }: { r: TaxResult; year: number; k: DetailKey; own?: Sheet; opportunities: Opp[] }) {
  if (k === "revenus" || k === "deductions" || k === "autres") return <Detail r={r} section={k} />;
  // Retiré du revenu AVANT le calcul de l'impôt (≠ réductions d'impôt, retirées de l'impôt lui-même)
  if (k === "frais") return (
    <div className="space-y-3 text-small">
      <TaxLines lines={r.lines.filter((l) => /^(costs|maint)\d/.test(l.id))} title="Lignes" empty="Aucun frais déduit." />
    </div>
  );
  if (k === "calcul") return <div className="space-y-6"><TaxBrackets r={r} /><TaxLines lines={r.lines.filter((l) => l.section === "calcul")} title="Ligne par ligne" /></div>;
  if (k === "placements") return (
    <div className="space-y-6">
      <TaxLines lines={r.lines.filter((l) => l.section === "placements")} title="Placements dans la fiche" empty="Aucun revenu de placement." />
      {own && <TaxYearView embeddedYear={year} onChange={own.refreshInterest} />}
    </div>
  );
  if (k === "paye") return (
    <div className="space-y-3 text-small">
      <p>Déjà payé : <strong className="tabular-nums"><Amount value={r.ipp.credits} digits={0} /></strong></p>
      <TaxLines lines={r.lines.filter((l) => /précompte|versement/i.test(l.label))} title="Lignes" empty="Aucun précompte saisi." />
      {own && <Link className="underline" href={`/parametres/profil-fiscal?annee=${year}#salaire`}>Fiches de paie, mois par mois</Link>}
    </div>
  );
  return <TaxOpportunities list={opportunities} onState={own?.setOppState} />;
}
