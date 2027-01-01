"use client";
// Impôts du couple (les deux ont donné leur accord) : ensemble ou séparément, les deux résultats côte à côte, celui que prévoit
// la loi désigné. Vue d'un prénom : sa déclaration seule. Lecture : chacun remplit son profil dans Paramètres.
import { Rings, useRing } from "@/components/couple/Rings";
import { useTaxConsent } from "@/components/tax/TaxAsk";
import { DETAIL_TITLE, DetailBody, SheetBody, taxMenu, taxYears, useTaxPage, type Opp } from "@/components/tax/TaxSheet";
import { isUnknown } from "@/components/tax/taxState";
import { useCoupleTax } from "@/components/tax/useCoupleTax";
import Amount from "@/components/ui/Amount";
import Drawer from "@/components/ui/Drawer";
import { fieldBase } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useCouple } from "@/lib/couple/client";
import type { CoupleTax, TaxMode } from "@/lib/tax/couple";
import type { TaxResult } from "@/lib/tax/engine";

const LAW: Record<TaxMode, string> = { joint: "une déclaration commune", separate: "deux déclarations" };
function Outcome({ r }: { r: TaxResult }) { return isUnknown(r) ? <>—</> : <><small>{r.ipp.result < 0 ? "Remboursement" : "Supplément"}</small> <Amount value={Math.abs(r.ipp.result)} digits={0} /></>; }

function Modes({ c, mode, onPick }: { c: CoupleTax; mode: TaxMode; onPick: (m: TaxMode) => void }) {
  const ring = useRing(); // part de chacun dans le sens du total : 367 € = 67 € + 300 €
  return (
    <div role="radiogroup" aria-label="Calcul de l'impôt" className="tax-modes">
      {(["joint", "separate"] as const).map((m) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => { if (mode !== m) onPick(m); }}>
          <span className="tax-mode-name">{m === "joint" ? "Ensemble" : "Séparément"}{c.legal === m && <span className="tax-mode-law">prévu par la loi</span>}</span>
          <span className="tax-mode-value"><Outcome r={m === "joint" ? c.joint.result : c.separate} /></span>
          <span className="tax-mode-sub">{m === "joint" ? "Une déclaration commune" : c.own.map((o) => <span key={o.id} className="inline-flex items-center gap-1.5"><Rings kind={ring(o.id)} size={12} />{o.name} {isUnknown(o.result) ? "—" : <Amount value={o.result.ipp.result * (c.separate.ipp.result < 0 ? -1 : 1)} digits={0} />}</span>)}</span>
        </button>
      ))}
    </div>
  );
}

export default function CoupleSheet() {
  const { now, year, detail, go } = useTaxPage(); const { me } = useCouple(); const toast = useToast(); const consent = useTaxConsent();
  const { c, params, mode, pick, opportunities, who, loading, error, refresh } = useCoupleTax(year);
  const one = who >= 0 && c ? c.own[who] : null; const r = !c ? null : one ? one.result : mode === "joint" ? c.joint.result : c.separate;
  const profil = (step: string) => `/parametres/profil-fiscal?annee=${year}&etape=${step}`;
  const missing = (!c ? [] : one ? c.missing.separate.filter((m) => m.owner === one.id) : c.missing[mode]).map((m) => ({ key: m.key, label: m.label, href: m.owner == null || m.owner === me ? profil(m.step) : undefined })); // l'autre personne remplit son profil
  const status = !c || one ? [] : [...c.notes.map((n) => ({ text: n.label, href: profil(n.key.startsWith("ov") ? "immobilier" : "situation") })), ...(c.legal && c.legal !== mode ? [{ text: `Simulation : la loi prévoit ${LAW[c.legal]}` }] : [])];
  return (
    <div className="rise space-y-8">
      <PageHeader title="Impôts" menu={taxMenu(year, r, consent)}>
        <select aria-label="Année de revenus" className={`${fieldBase} px-3 py-2`} value={year} onChange={(e) => go({ annee: e.target.value })}>
          {taxYears(now, params).map((y) => <option key={y} value={y}>Revenus {y}</option>)}
        </select>
      </PageHeader>
      {error ? <ErrorState message={error} onRetry={refresh} /> : loading || !c || !r ? <PageSkeleton rows={6} /> : (
        <SheetBody r={r} year={year} open={(d) => go({ detail: d })} opportunities={opportunities as Opp[]} missing={missing} status={status}>
          {!one && <Modes c={c} mode={mode} onPick={async (m) => { if (!(await pick(m))) toast("Choix non enregistré", "error"); }} />}
        </SheetBody>
      )}
      <Drawer open={!!detail && !!r} title={detail ? DETAIL_TITLE[detail] : ""} onClose={() => go({ detail: null })}>
        {detail && r && <DetailBody r={r} year={year} k={detail} opportunities={opportunities as Opp[]} />}
      </Drawer>
    </div>
  );
}
