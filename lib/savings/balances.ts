// Soldes de fin de mois attendus, par compte (pré-remplissage ; vous confirmez d'un geste ou corrigez).
//  attendu(compte) = solde confirmé du mois précédent + revenus − dépenses du mois affectés à ce compte
//  Lignes sans compte (et lignes « sans date ») → compte principal (le premier de la liste) ; l'argent investi net
//  (achats − ventes) sort du compte principal. Solde précédent inconnu → pas de pré-remplissage (jamais 0 inventé).
const r2 = (x: number) => Math.round(x * 100) / 100;

export function expectedAccountBalances(input: {
  accounts: { id: string }[]; prev: Record<string, number> | null; prevTotal: number | null;
  days: { group: string; amount: number; accountId?: string | null }[]; undated: { group: string; amount: number }[]; netInvested: number;
}) {
  const sign = (g: string) => (g === "revenus" ? 1 : g === "fixes" || g === "variables" ? -1 : 0);
  if (!input.accounts.length) {
    if (input.prevTotal == null) return { total: null, perAccount: {} as Record<string, number | null> };
    const flow = [...input.days, ...input.undated].reduce((a, e) => a + sign(e.group) * e.amount, 0) - input.netInvested;
    return { total: r2(input.prevTotal + flow), perAccount: {} as Record<string, number | null> };
  }
  const main = input.accounts[0].id; const ids = new Set(input.accounts.map((a) => a.id));
  const per: Record<string, number | null> = {};
  for (const a of input.accounts) {
    const prev = input.prev?.[a.id];
    if (prev == null) { per[a.id] = null; continue; }
    const mine = input.days.filter((d) => (d.accountId && ids.has(d.accountId) ? d.accountId : main) === a.id);
    let v = prev + mine.reduce((s, e) => s + sign(e.group) * e.amount, 0);
    if (a.id === main) v += input.undated.reduce((s, e) => s + sign(e.group) * e.amount, 0) - input.netInvested;
    per[a.id] = r2(v);
  }
  const vals = Object.values(per);
  return { total: vals.every((v) => v != null) ? r2(vals.reduce((s, v) => s + (v ?? 0), 0)) : null, perAccount: per };
}

/** Mois passés (12 derniers) avec des saisies mais sans solde de fin de mois. */
export function missingBalances(entries: { year: number; month: number }[], balances: { year: number; month: number; endBalance: number | null }[], today = new Date()) {
  const cur = today.getFullYear() * 12 + today.getMonth();
  const seen = new Set(entries.map((e) => e.year * 12 + e.month - 1));
  const out: { year: number; month: number }[] = [];
  for (let i = cur - 12; i < cur; i++) if (seen.has(i) && !balances.some((b) => b.year * 12 + b.month - 1 === i && b.endBalance != null)) out.push({ year: Math.floor(i / 12), month: (i % 12) + 1 });
  return out;
}
