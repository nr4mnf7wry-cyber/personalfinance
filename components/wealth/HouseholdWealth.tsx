"use client";

import { useEffect, useMemo, useState } from "react";
import Amount from "@/components/ui/Amount";
import { getJson } from "@/lib/api";
import { memberWealth as computeMemberWealth } from "@/lib/finance/wealth";
import { formatDate } from "@/lib/format";
import { currenciesOf } from "@/lib/fx/rates";
import { useRates } from "@/lib/hooks/useRates";
import { msg } from "@/lib/i18n/wealth";

const MODULE_LABELS: Record<string, string> = {
  entries: "saisie",
  investments: "investissements cotés",
  private_investments: "investissements non cotés",
  debts: "dettes",
  accounts: "comptes",
  goals: "objectifs",
};

export default function HouseholdWealth({ myWealth, asOf, refDate }: { myWealth: number; asOf: Date | null; refDate: Date }) {
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getJson("/api/household/shared-data", { members: [] })
      .then((d) => { setMembers(d.members ?? []); setLoading(false); });
  }, []);

  const currencies = useMemo(() => currenciesOf(...members.flatMap((m) => [m.data?.transactions ?? [], m.data?.privateInvestments ?? []])), [members]);
  const { rates } = useRates(currencies);
  const memberWealths = useMemo(() => members.map((m) => ({ ...m, wealth: computeMemberWealth(m.data, rates, refDate) })), [members, rates, refDate]);
  const householdTotal = myWealth + memberWealths.reduce((s, m) => s + m.wealth.wealth, 0);

  if (loading || members.length === 0) return null;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{msg("wealth.householdWealth.patrimoine_du_foyer")}</h2>
        <p className="text-sm text-gray-400">
          {msg("wealth.householdWealth.uniquement_ce_que_chaque")}
        </p>
      </div>

      <div className="card p-5">
        <p className="text-sm text-gray-500">{msg("wealth.householdWealth.patrimoine_cumule_du_foyer")}</p>
        <p className="text-2xl font-semibold text-ink"><Amount value={householdTotal} /></p>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="card p-5">
          <p className="text-sm text-gray-500">{msg("wealth.householdWealth.vous")}</p>
          <p className="text-xl font-semibold"><Amount value={myWealth} /></p>
          <p className="text-xs text-gray-400 mt-1">au prix d'acquisition{asOf ? ` · au ${formatDate(asOf)}` : " · solde non saisi"}</p>
        </div>
        {memberWealths.map((m) => (
          <div key={m.id} className="card p-5">
            <p className="text-sm text-gray-500">{m.name}</p>
            <p className="text-xl font-semibold"><Amount value={m.wealth.wealth} /></p>
            <p className="text-xs text-gray-400 mt-1">
              au prix d'acquisition{m.wealth.asOf ? ` · au ${formatDate(m.wealth.asOf)}` : m.data?.balances ? " · solde non saisi" : ""}{m.wealth.excluded.length ? ` · taux de change indisponible : ${m.wealth.excluded.join(", ")}` : ""}
            </p>
            <p className="text-xs text-gray-400 mt-1">
              partage : {m.sharedModules.map((mod: string) => MODULE_LABELS[mod] ?? mod).join(", ")}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
