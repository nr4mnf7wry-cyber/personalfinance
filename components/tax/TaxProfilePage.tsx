"use client";
// Paramètres › Profil fiscal : le profil (pré-rempli depuis vos dettes, véhicules et fiches de paie) et le salaire mois par mois.
// Strictement personnel et chiffré ; montré à l'autre personne d'un compte à deux seulement avec l'accord des deux (lib/server/taxSharing).
import { useRouter, useSearchParams } from "next/navigation";
import TaxProfileWizard from "@/components/tax/TaxProfileWizard";
import TaxSalary from "@/components/tax/TaxSalary";
import { useTaxSheet } from "@/components/tax/useTaxSheet";
import { fieldBase } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { useTaxYear } from "@/lib/hooks/useTaxYear";

export default function TaxProfilePage() {
  const sp = useSearchParams() ?? new URLSearchParams();
  const now = new Date().getFullYear(); const known = useTaxYear(Number(sp.get("annee")) || null); return known == null ? <div className="space-y-8"><PageHeader title="Profil fiscal" /><PageSkeleton rows={6} /></div> : <Body year={known} now={now} />;
}
function Body({ year, now }: { year: number; now: number }) {
  const router = useRouter(); const sp = useSearchParams() ?? new URLSearchParams();
  const go = (patch: Record<string, string | null>) => { const q = new URLSearchParams(sp.toString()); for (const [k, v] of Object.entries(patch)) { if (v == null) q.delete(k); else q.set(k, v); } router.replace(`/parametres/profil-fiscal?${q}`, { scroll: false }); };
  const t = useTaxSheet(year);
  return (
    <div className="space-y-8">
      <PageHeader title="Profil fiscal">
        <select aria-label="Année de revenus" className={`${fieldBase} px-3 py-2`} value={year} onChange={(e) => go({ annee: e.target.value })}>
          {[now, now - 1].map((y) => <option key={y} value={y}>Revenus {y}</option>)}
        </select>
      </PageHeader>
      {t.error ? <ErrorState message={t.error} onRetry={t.refresh} /> : t.loading || !t.profile || !t.result ? <PageSkeleton rows={6} /> : (<>
        <TaxProfileWizard t={t} year={year} step={sp.get("etape")} onStep={(s) => go({ etape: s })} />
        <section id="salaire" aria-label="Salaire mois par mois" className="space-y-3 scroll-mt-24">
          <h2 className="text-h2">Salaire mois par mois</h2>
          <TaxSalary t={t} year={year} />
        </section>
      </>)}
    </div>
  );
}
