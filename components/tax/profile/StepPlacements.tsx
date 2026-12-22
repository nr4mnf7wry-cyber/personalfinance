"use client";
import Link from "next/link";
import { Note } from "@/components/help/Help";
import { YesNo, Grid, Block, type StepProps } from "@/components/tax/profile/fields";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import Amount from "@/components/ui/Amount";
import { msg } from "@/lib/i18n/tax";

export function Placements({ p, up, t }: StepProps & { t: TaxSheet }) {
  const a = t.app!;
  const rows: [string, number | null][] = [
    ["Dividendes bruts", a.dividends?.gross ?? null], ["Précompte sur dividendes", a.dividends?.withheld ?? null], ["Précompte récupérable (exonération)", a.dividends?.recoverable ?? null],
    ["Intérêts d'épargne réglementée", a.regulatedInterest.length ? a.regulatedInterest.reduce((x, h) => x + h.gross, 0) : null],
    ["TOB payée", a.tob?.paid ?? null], ["Plus-values nettes réalisées", a.cgt?.net ?? null], ["Épargne-pension versée", a.pensionSavingsFromInvestments],
  ];
  return (
    <div className="space-y-5">
      <Block title={msg("tax.stepPlacements.repris_de_placements")} action={<Link href="?vue=placements" className="text-small text-accent-strong hover:underline underline-offset-2">{msg("tax.stepPlacements.detail_et_saisie_des")}</Link>}>
        <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-1 text-small">
          {rows.map(([l, v]) => <div key={l} className="flex justify-between gap-4 border-b border-line py-1"><dt className="text-muted">{l}</dt><dd className="tabular-nums">{v == null ? <span className="text-muted">{msg("tax.stepPlacements.aucune_donnee")}</span> : <Amount value={v} digits={0} />}</dd></div>)}
        </dl>
        <Note>{msg("tax.stepPlacements.ces_montants_viennent_de")}</Note>
      </Block>
      <Block title={msg("tax.stepPlacements.obligations_de_declaration_checklist")}>
        <Grid>
          <YesNo label={msg("tax.stepPlacements.compte_bancaire_ou_titres")} value={p.reporting.foreignAccounts} onChange={(v) => up((d) => { d.reporting.foreignAccounts = v; })} />
          {p.reporting.foreignAccounts && <YesNo label={msg("tax.stepPlacements.communique_au_point_de")} value={p.reporting.declaredCPC} onChange={(v) => up((d) => { d.reporting.declaredCPC = v; })} tip={msg("tax.stepPlacements.obligation_unique_par_compte")} />}
          <YesNo label={msg("tax.stepPlacements.assurance_vie_souscrite_a")} value={p.reporting.foreignLifeInsurance} onChange={(v) => up((d) => { d.reporting.foreignLifeInsurance = v; })} />
        </Grid>
      </Block>
    </div>
  );
}
