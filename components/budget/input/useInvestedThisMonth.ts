// Montant net investi (bourse + non coté) du mois, pour l'ajustement et le contrôle mensuel.
import { useEffect, useState } from "react";
import { getJson } from "@/lib/api";
import { investmentCashFlowEur } from "@/lib/finance/aggregate";
import { formatDate } from "@/lib/format";
import { loadRate, toRates, rateOf } from "@/lib/fx/rates";

export function useInvestedThisMonth(year: number, month: number, reloadKey: number) {
  // null = investi du mois inconnu (lecture en cours ou en échec) : pas d'ajustement ni de contrôle calculés sans lui
  const [investedThisMonth, setInvestedThisMonth] = useState<number | null>(null);
  const [investError, setInvestError] = useState<string | null>(null);
  const [investedDetail, setInvestedDetail] = useState<{ label: string; amount: number }[]>([]);

  // Montant net investi (bourse + non coté) ce mois-ci, pour le contrôle mensuel —
  // l'argent investi sort du compte sans être une "dépense" au sens propre.
  useEffect(() => {
    let cancelled = false;
    setInvestedThisMonth(null); setInvestedDetail([]); setInvestError(null);
    Promise.all([
      getJson("/api/investments"),
      getJson("/api/private-investments"),
    ]).then(([transactions, privateInvestments]: [any[], any[]]) => {
      const currencies = Array.from(new Set([
        ...transactions.map((t) => t.currency),
        ...privateInvestments.map((p) => p.currency),
      ].filter((c) => c && c !== "EUR")));

      Promise.all(currencies.map((c) => loadRate(c)))
        .then((rateInfos) => {
          if (cancelled) return;
          const rates = toRates(rateInfos);

          const listedTx = transactions.filter((t) => { const d = new Date(t.date); return d.getFullYear() === year && d.getMonth() + 1 === month; });
          // sortie réelle du compte, au taux BCE du jour de l'opération quand il est enregistré (lib/finance/aggregate, même calcul que l'épargne)
          const cash = (t: any) => investmentCashFlowEur(t, rates);
          const listed = listedTx.reduce((s, t) => s + cash(t), 0);

          // Création d'un nouvel investissement non coté = argent qui sort du compte (+)
          const newPI = privateInvestments.filter((p) => { const d = new Date(p.startDate); return d.getFullYear() === year && d.getMonth() + 1 === month; });
          const nonListedNew = newPI.reduce((s, p) => s + p.amountInvested * rateOf(rates, p.currency), 0);

          // Clôture d'un investissement non coté = argent qui REVIENT sur le compte (-),
          // symétrique à une vente d'action
          const closedPI = privateInvestments.filter((p) => p.closedAt && (() => { const d = new Date(p.closedAt); return d.getFullYear() === year && d.getMonth() + 1 === month; })());
          const nonListedClosed = closedPI.reduce((s, p) => s - (p.closedAmount ?? 0) * rateOf(rates, p.currency), 0);

          setInvestedDetail([
            ...listedTx.map((t) => ({
              label: `${t.type === "vente" ? "Vente" : "Achat"} ${t.ticker} (${formatDate(t.date)})`,
              amount: cash(t),
            })),
            ...newPI.map((p) => ({ label: `Nouvel investissement "${p.name}" (${formatDate(p.startDate)})`, amount: p.amountInvested * rateOf(rates, p.currency) })),
            ...closedPI.map((p) => ({ label: `Clôture "${p.name}" (${formatDate(p.closedAt)})`, amount: -(p.closedAmount ?? 0) * rateOf(rates, p.currency) })),
          ]);
          // devise sans taux : montant investi inconnu, jamais compté pour 0 (le contrôle et l'ajustement sont suspendus)
          const missingRate = [...listedTx.filter((t) => t.currency && t.currency !== "EUR" && !(t.fxRateToEur > 0)).map((t) => t.currency),
            ...newPI.map((p) => p.currency), ...closedPI.map((p) => p.currency)].some((c) => c && c !== "EUR" && rateOf(rates, c) === 0);
          if (missingRate) { setInvestedThisMonth(null); setInvestError("Montant investi du mois inconnu : taux de change indisponible."); return; }
          setInvestedThisMonth(listed + nonListedNew + nonListedClosed);
        });
    }).catch((e: Error) => { if (!cancelled) setInvestError(`Montant investi du mois indisponible : ${e.message}`); });
    return () => { cancelled = true; };
  }, [year, month, reloadKey]);

  return { investedThisMonth, investError, investedDetail };
}
