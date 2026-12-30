"use client";
// Patrimoine du foyer : ce que chaque membre partage, sur une base commune (placements au prix d'achat, car les cours des
// autres membres ne sont pas lus). Rien n'est affiché sans partage.
import { useEffect, useMemo, useState } from "react";
import Amount from "@/components/ui/Amount";
import Facts from "@/components/ui/Facts";
import { getJson } from "@/lib/api";
import { memberWealth } from "@/lib/finance/wealth";
import { currenciesOf } from "@/lib/fx/rates";
import { useRates } from "@/lib/hooks/useRates";

export default function HouseholdWealth({ myWealth, refDate }: { myWealth: number; refDate: Date }) {
  const [members, setMembers] = useState<any[]>([]);
  useEffect(() => { getJson("/api/household/shared-data", { members: [] }).then((d) => setMembers(d.members ?? [])); }, []);
  const currencies = useMemo(() => currenciesOf(...members.flatMap((m) => [m.data?.transactions ?? [], m.data?.privateInvestments ?? []])), [members]);
  const { rates } = useRates(currencies);
  const list = useMemo(() => members.map((m) => ({ id: m.id as string, name: m.name as string, w: memberWealth(m.data, rates, refDate) })), [members, rates, refDate]);
  if (!members.length) return null;
  const note = (w: (typeof list)[number]["w"]) => (w.excluded.length ? "taux de change à compléter" : !w.asOf ? "comptes à compléter" : undefined);
  return <Facts title="Foyer, placements au prix d'achat" items={[{ label: "Ensemble", value: <Amount value={myWealth + list.reduce((a, m) => a + m.w.wealth, 0)} digits={0} /> }, { label: "Moi", value: <Amount value={myWealth} digits={0} /> },
    ...list.map((m) => ({ label: m.name, value: <Amount value={m.w.wealth} digits={0} />, sub: note(m.w) }))]} />;
}
