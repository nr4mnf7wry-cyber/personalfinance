"use client";
// Patrimoine › Fiscalité — une seule page, compréhensible en moins de 10 secondes, sans défilement sur ordinateur :
//  1. trois chiffres : impôt estimé, déjà payé, remboursement attendu / supplément à payer (le plus grand) ;
//  2. une cascade du brut au résultat — chaque barre ouvre le détail dans un tiroir ;
//  3. au plus 3 opportunités (économie + échéance), les autres dans un tiroir ;
//  4. les informations manquantes, avec un lien direct ;
//  5. pied : année, dernier calcul, « Estimation – pas un avis fiscal ».
// Le moteur et les paramètres sont inchangés (lib/tax/engine.ts) ; le profil fiscal est dans Paramètres › Profil fiscal.
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { Detail } from "@/components/tax/TaxDetail";
import TaxLines, { KindBadge } from "@/components/tax/TaxLines";
import { OpportunityCard } from "@/components/tax/TaxOpportunities";
import { useTaxSheet, type TaxSheet as Sheet } from "@/components/tax/useTaxSheet";
import Amount from "@/components/ui/Amount";
import Drawer from "@/components/ui/Drawer";
import { fieldBase } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { downloadCsv } from "@/lib/csv";
import { formatDateTime } from "@/lib/format";
import { completeness } from "@/lib/tax/profile";

const TaxOpportunities = dynamic(() => import("@/components/tax/TaxOpportunities"), { loading: () => <PageSkeleton rows={3} /> });
const TaxYearView = dynamic(() => import("@/components/tax/TaxYearView"), { loading: () => <PageSkeleton rows={3} /> });

type DetailKey = "revenus" | "frais" | "deductions" | "calcul" | "placements" | "autres" | "paye" | "opportunites";
const DETAIL_TITLE: Record<DetailKey, string> = { revenus: "Revenus et cotisations", frais: "Frais et déductions (avant l'impôt)", deductions: "Déductions et réductions", calcul: "Calcul de l'impôt", placements: "Revenus de placements",
  autres: "Additionnels et autres taxes", paye: "Déjà payé (précomptes et versements)", opportunites: "Toutes les opportunités" };
// Barre de la cascade (étape du moteur) → détail ouvert
const STEP_DETAIL: Record<string, DetailKey> = { "Revenus bruts": "revenus", "Cotisations sociales": "revenus", "Frais et déductions": "frais", "Revenu imposable": "revenus",
  "Impôt selon le barème": "calcul", "Quotité exemptée": "calcul", "Réductions d'impôt": "deductions", "Revenus distincts": "placements", "Additionnels communaux": "autres",
  "Précomptes et versements": "paye", Supplément: "calcul", Remboursement: "calcul" };

export default function TaxSheet() {
  const router = useRouter();
  const sp = useSearchParams() ?? new URLSearchParams();
  const now = new Date().getFullYear();
  const year = Number(sp.get("annee")) || now;
  const detail = (sp.get("detail") as DetailKey | null) ?? null;
  const go = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v == null) q.delete(k); else q.set(k, v); }
    router.replace(`/patrimoine/fiscalite${q.toString() ? `?${q}` : ""}`, { scroll: false });
  };
  // Anciennes adresses (?vue=…) : profil et salaire → Paramètres ; les autres vues → détail en tiroir
  useEffect(() => {
    const v = sp.get("vue"); if (!v) return;
    if (v === "profil" || v === "salaire") { router.replace(`/parametres/profil-fiscal?annee=${year}${sp.get("etape") ? `&etape=${sp.get("etape")}` : ""}${v === "salaire" ? "#salaire" : ""}`); return; }
    const map: Record<string, DetailKey> = { revenus: "revenus", deductions: "deductions", placements: "placements", autres: "autres", opportunites: "opportunites" };
    go({ vue: null, etape: null, detail: map[v] ?? null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const t = useTaxSheet(year);
  const years = useMemo(() => Array.from(new Set([now, now - 1, ...Array.from(new Set((t.params ?? []).map((p: any) => p.incomeYear)))])).filter((y) => y >= 2025).sort((a, b) => b - a), [t.params, now]);

  const exportCsv = () => {
    if (!t.result) return;
    const rows: (string | number)[][] = [["Section", "Ligne", "Montant (EUR)", "Statut", "Traitement", "Source"]];
    t.result.lines.forEach((l) => rows.push([l.section, l.label, l.amount == null ? "" : l.amount.toFixed(2), l.status, l.treatment, l.source]));
    rows.push(["", "Estimation pour préparer la déclaration — pas un avis fiscal", "", "", "", ""]);
    downloadCsv(`fiche-fiscale-revenus-${year}.csv`, rows);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Fiscalité" subtitle={`Revenus ${year} · exercice d'imposition ${year + 1}`}
        menu={[{ label: "Profil fiscal", href: `/parametres/profil-fiscal?annee=${year}` }, { label: "Exporter la fiche (CSV)", onClick: exportCsv }, { label: "Paramètres fiscaux et sources", href: "/parametres/fiscalite" }]}>
        <select aria-label="Année de revenus" className={`${fieldBase} px-3 py-2`} value={year} onChange={(e) => go({ annee: e.target.value })}>
          {years.map((y) => <option key={y} value={y}>Revenus {y}</option>)}
        </select>
      </PageHeader>
      {t.error ? <ErrorState message={t.error} onRetry={t.refresh} />
        : t.loading || !t.result || !t.profile ? <PageSkeleton rows={6} />
        : <Sheet1 t={t} year={year} open={(d) => go({ detail: d })} />}
      <Drawer open={!!detail && !!t.result} title={detail ? DETAIL_TITLE[detail] : ""} onClose={() => go({ detail: null })}>
        {detail && t.result && <DetailBody t={t} year={year} k={detail} />}
      </Drawer>
    </div>
  );
}

function Sheet1({ t, year, open }: { t: Sheet; year: number; open: (d: DetailKey) => void }) {
  const r = t.result!;
  const refund = r.ipp.result < 0;
  const comp = completeness(t.profile!);
  const opps = (t.opportunities as any[]).filter((o) => !o.userStatus && o.status !== "used");
  return (
    <div className="space-y-6">
      {!t.encryption && <p className="text-small text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2">Chiffrement non configuré : le profil fiscal ne peut pas être enregistré.</p>}
      {/* 1. Trois chiffres */}
      <section aria-label="Résultat" className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1.4fr] gap-px bg-line rounded-lg overflow-hidden border border-line">
        <Figure label="Impôt estimé" value={r.ipp.total} note={<>tous prélèvements : <Amount value={r.totalBurden} digits={0} /></>} />
        <Figure label="Déjà payé" value={r.ipp.credits} note="précomptes et versements anticipés" />
        <div className="bg-surface p-4">
          <p className="text-caption text-muted">{refund ? "Remboursement attendu" : "Supplément à payer"}</p>
          <p className={`text-display tabular-nums leading-tight ${refund ? "text-positive" : "text-ink"}`} aria-live="polite"><Amount value={Math.abs(r.ipp.result)} digits={0} /></p>
          <p className="text-caption text-muted flex items-center gap-2"><KindBadge kind={r.provisional ? "provisoire" : "estimation"} />{!r.complete && <span className="text-warning">incomplète</span>}{t.calculating && <span role="status">calcul…</span>}</p>
        </div>
      </section>

      <div className="grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-6 items-start">
        {/* 2. Cascade */}
        <Cascade r={r} open={open} />
        <div className="space-y-6">
          {/* 3. Opportunités (3 au plus) */}
          <section aria-label="Opportunités" className="space-y-2">
            <div className="flex items-baseline justify-between"><h2 className="text-h3">Opportunités</h2>
              {opps.length > 3 && <button type="button" className="text-small underline" onClick={() => open("opportunites")}>Voir les {opps.length}</button>}</div>
            {opps.length === 0 ? <p className="text-small text-muted">Aucune opportunité détectée pour l'instant.</p> : (
              <div className="grid gap-2">{opps.slice(0, 3).map((o) => <OpportunityCard key={o.key} o={o} compact />)}</div>
            )}
          </section>
          {/* 4. Informations manquantes */}
          <section aria-label="Informations manquantes" className="space-y-2">
            <h2 className="text-h3">Informations manquantes {comp.missing.length + r.missingParams.length > 0 && <span className="text-muted font-normal">· {comp.missing.length + r.missingParams.length}</span>}</h2>
            {comp.missing.length === 0 && r.missingParams.length === 0 ? <p className="text-small text-muted">Profil complet ({comp.pct} %).</p> : (
              <ul className="text-small divide-y divide-line border border-line rounded-lg bg-surface">
                {comp.missing.slice(0, 5).map((m) => <li key={m.key}><Link className="flex items-start gap-2 px-3 py-2 hover:bg-gray-50" href={`/parametres/profil-fiscal?annee=${year}&etape=${m.step}`}>
                  <span aria-hidden="true" className="mt-1 h-3 w-3 rounded-sm border border-gray-400 shrink-0" /><span><span className="text-ink">{m.label}</span> <span className="text-muted">— {m.impact}</span></span></Link></li>)}
                {comp.missing.length > 5 && <li><Link className="block px-3 py-2 text-muted hover:bg-gray-50" href={`/parametres/profil-fiscal?annee=${year}`}>+ {comp.missing.length - 5} autres dans le profil fiscal</Link></li>}
                {r.missingParams.length > 0 && <li><Link className="flex items-start gap-2 px-3 py-2 hover:bg-gray-50" href="/parametres/fiscalite"><span aria-hidden="true" className="mt-1 h-3 w-3 rounded-sm border border-gray-400 shrink-0" />
                  <span><span className="text-ink">{r.missingParams.length > 1 ? `${r.missingParams.length} paramètres fiscaux ${year} manquants` : `1 paramètre fiscal ${year} manquant`}</span> <span className="text-muted">— lignes concernées non calculées</span></span></Link></li>}
              </ul>
            )}
            {r.warnings.slice(0, 2).map((w, i) => <p key={i} className="text-caption text-warning">{w.text}</p>)}
          </section>
        </div>
      </div>
      {/* 5. Pied */}
      <p className="text-caption text-muted border-t border-line pt-3">
        Revenus {year} · exercice d'imposition {year + 1} · dernier calcul {t.lastRun.at ? formatDateTime(t.lastRun.at) : "à l'instant"}{r.toCheck > 0 ? ` · ${r.toCheck} paramètre(s) à vérifier` : ""} · <strong className="font-medium">Estimation – pas un avis fiscal</strong>
      </p>
    </div>
  );
}

function Figure({ label, value, note }: { label: string; value: number; note: React.ReactNode }) {
  return (
    <div className="bg-surface p-4">
      <p className="text-caption text-muted">{label}</p>
      <p className="text-h2 tabular-nums"><Amount value={value} digits={0} /></p>
      <p className="text-caption text-muted">{note}</p>
    </div>
  );
}

// Cascade : barres horizontales (une par étape du moteur), décalées comme un pont ; clic = détail
function Cascade({ r, open }: { r: NonNullable<Sheet["result"]>; open: (d: DetailKey) => void }) {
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
    <section aria-label="Du revenu brut au résultat" className="card p-4 space-y-1">
      <h2 className="text-h3 mb-2">Du revenu brut au résultat</h2>
      <ol className="space-y-1">
        {rows.map((s, i) => (
          <li key={i} className={s.label === "Impôt selon le barème" ? "pt-2 mt-1 border-t border-line" : ""}>
            <button type="button" onClick={() => open(STEP_DETAIL[s.label] ?? "calcul")} className="w-full grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_6.5rem] items-center gap-3 text-small rounded px-1 py-1 hover:bg-gray-50 text-left"
              aria-label={`${s.label} : ${Math.round(s.value)} euros — voir le détail`}>
              <span className={`truncate ${s.kind === "subtotal" || s.kind === "end" ? "font-medium text-ink" : "text-muted"}`}>{s.label}</span>
              <span className="relative h-3" aria-hidden="true">
                <span className={`absolute inset-y-0 rounded-sm ${color(s.kind, s.value)}`} style={{ left: `${((s.from - lo) / span) * 100}%`, width: `${Math.max(0.4, ((s.to - s.from) / span) * 100)}%` }} />
              </span>
              <span className={`tabular-nums text-right ${s.kind === "end" ? "font-semibold" : ""}`}>{s.kind === "minus" ? "−" : s.kind === "plus" ? "+" : ""}<Amount value={Math.abs(s.value)} digits={0} /></span>
            </button>
          </li>
        ))}
      </ol>
      <p className="text-caption text-muted pt-1">Vert : diminue · rouge : augmente. Cliquez sur une barre pour le détail et les sources.</p>
    </section>
  );
}

function DetailBody({ t, year, k }: { t: Sheet; year: number; k: DetailKey }) {
  const r = t.result!;
  if (k === "revenus" || k === "deductions" || k === "autres") return <Detail t={t} section={k} />;
  // Retiré du revenu AVANT le calcul de l'impôt (≠ réductions d'impôt, retirées de l'impôt lui-même)
  if (k === "frais") return (
    <div className="space-y-3 text-small">
      <p>Ce qui est retiré du revenu <strong>avant</strong> le calcul de l'impôt : vos frais professionnels (forfait légal, ou frais réels s'ils sont plus élevés) et, s'il y en a, les rentes alimentaires déductibles. À ne pas confondre avec les réductions d'impôt (épargne-pension, garde d'enfants…), retirées plus bas, de l'impôt lui-même.</p>
      <TaxLines lines={r.lines.filter((l) => /^(costs|maint)\d/.test(l.id))} title="Lignes" empty="Aucun frais déduit." />
    </div>
  );
  if (k === "calcul") return <TaxLines lines={r.lines.filter((l) => l.section === "calcul")} title="Calcul de l'impôt" />;
  if (k === "placements") return (
    <div className="space-y-6">
      <TaxLines lines={r.lines.filter((l) => l.section === "placements")} title="Placements dans la fiche" empty="Aucun revenu de placement." />
      <TaxYearView embeddedYear={year} onChange={t.refreshInterest} />
    </div>
  );
  if (k === "paye") return (
    <div className="space-y-3 text-small">
      <p>Déjà payé : <strong className="tabular-nums"><Amount value={r.ipp.credits} digits={0} /></strong> (précomptes professionnels et versements anticipés).</p>
      <TaxLines lines={r.lines.filter((l) => /précompte|versement/i.test(l.label))} title="Lignes" empty="Aucun précompte saisi." />
      <p className="text-muted">Les précomptes viennent de vos fiches de paie : <Link className="underline" href={`/parametres/profil-fiscal?annee=${year}#salaire`}>Salaire mois par mois</Link>.</p>
    </div>
  );
  return <TaxOpportunities t={t} year={year} />;
}
