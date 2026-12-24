// Fournisseurs de prix (côté serveur). Abstraction : ajouter ou remplacer une source sans
// toucher au reste de l'application. Chaque fournisseur renvoie des points datés.
//
//  • market : cotations de marché (Finnhub si FINNHUB_API_KEY, sinon Yahoo Finance — service
//             non officiel, conditions d'utilisation à respecter : usage personnel uniquement).
//  • eodhd  : VNI de fonds par ISIN (EOD Historical Data). Licence « non professionnelle » :
//             les données ne peuvent pas être affichées à d'autres personnes → activé uniquement
//             pour les comptes listés dans EODHD_ALLOWED_EMAILS (clé EODHD_API_KEY).
//  • manual : VNI ou valeur de relevé saisie par l'utilisateur (aucun appel externe).
export type ProviderPoint = { date: string; price: number; currency: string };
export type ProviderResult = { ok: true; points: ProviderPoint[] } | { ok: false; reason: string };
export type InstrumentRef = { ticker: string | null; isin: string | null; currency: string; priceSource: string };

const day = (unixSeconds: number) => new Date(unixSeconds * 1000).toISOString().slice(0, 10);

// Sous-unités renvoyées par Yahoo (casse significative : « GBp » = pence, « GBP » = livres).
// Le cours est ramené dans la devise principale avant tout enregistrement (sinon ×100).
const SUBUNITS: Record<string, { currency: string; factor: number }> = {
  GBp: { currency: "GBP", factor: 100 }, GBX: { currency: "GBP", factor: 100 },
  ZAc: { currency: "ZAR", factor: 100 }, ILA: { currency: "ILS", factor: 100 },
};
/** Devise de cotation Yahoo → devise principale et diviseur (vérifié AVANT la mise en majuscules). */
function quoteUnit(raw: string): { currency: string; factor: number } {
  return SUBUNITS[raw] ?? { currency: raw.toUpperCase(), factor: 1 };
}

async function yahooChart(ticker: string, fromDate?: Date): Promise<ProviderResult> {
  const now = Math.floor(Date.now() / 1000);
  const p1 = fromDate ? Math.floor(fromDate.getTime() / 1000) - 10 * 86400 : now - 10 * 86400;
  const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?period1=${p1}&period2=${now + 86400}&interval=1d`,
    { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store" }).catch(() => null);
  if (!res || !res.ok) return { ok: false, reason: "Cours introuvable — vérifiez le suffixe de bourse (.BR, .AS, .PA, .DE, .MI…)." };
  const data = await res.json().catch(() => null);
  const r = data?.chart?.result?.[0];
  const ts: number[] = r?.timestamp ?? [];
  const closes: (number | null)[] = r?.indicators?.quote?.[0]?.close ?? [];
  const { currency, factor } = quoteUnit(String(r?.meta?.currency ?? ""));
  if (!currency) return { ok: false, reason: "Devise de cotation inconnue." };
  const points: ProviderPoint[] = [];
  ts.forEach((t, i) => { if (closes[i] != null && closes[i]! > 0) points.push({ date: day(t), price: closes[i]! / factor, currency }); });
  const live = r?.meta?.regularMarketPrice;
  if (live && r?.meta?.regularMarketTime) points.push({ date: day(r.meta.regularMarketTime), price: live / factor, currency });
  // une valeur par jour (la dernière)
  const byDay = new Map(points.map((p) => [p.date, p]));
  return byDay.size ? { ok: true, points: Array.from(byDay.values()) } : { ok: false, reason: "Aucun cours renvoyé par la source." };
}

async function finnhubQuote(ticker: string, currency: string): Promise<ProviderResult | null> {
  const key = process.env.FINNHUB_API_KEY;
  if (!key) return null;
  // Clé en en-tête (jamais dans l'URL, qui finit dans les journaux des proxys). EODHD, lui, n'accepte que le paramètre d'URL.
  const res = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(ticker)}`, { cache: "no-store", headers: { "X-Finnhub-Token": key } }).catch(() => null);
  const d = res && res.ok ? await res.json().catch(() => null) : null;
  if (!d || !d.c || !d.t) return null;
  // Finnhub ne renvoie pas la devise : uniquement fiable pour les titres cotés dans la devise de l'instrument
  return { ok: true, points: [{ date: day(d.t), price: d.c, currency }] };
}

async function eodhdFund(isin: string): Promise<ProviderResult> {
  const key = process.env.EODHD_API_KEY;
  if (!key) return { ok: false, reason: "Source VNI non configurée (EODHD_API_KEY absent)." };
  const res = await fetch(`https://eodhd.com/api/search/${encodeURIComponent(isin)}?api_token=${key}&fmt=json&type=fund&limit=5`, { cache: "no-store" }).catch(() => null);
  const list = res && res.ok ? await res.json().catch(() => null) : null;
  const hit = Array.isArray(list) ? (list.find((x: any) => x.isPrimary) ?? list[0]) : null;
  if (!hit || !hit.previousClose || !hit.previousCloseDate) return { ok: false, reason: `Aucune VNI trouvée pour l'ISIN ${isin}.` };
  // devise absente : échec explicite (une VNI en USD comptée 1:1 en EUR serait fausse et « ok »)
  const currency = String(hit.Currency ?? "").trim().toUpperCase();
  if (!currency) return { ok: false, reason: "Devise de la VNI inconnue." };
  return { ok: true, points: [{ date: String(hit.previousCloseDate).slice(0, 10), price: Number(hit.previousClose), currency }] };
}

export function eodhdAllowedFor(email: string | null | undefined) {
  const allowed = (process.env.EODHD_ALLOWED_EMAILS ?? process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return !!email && allowed.includes(email.toLowerCase());
}

/** Récupère les prix d'un instrument ; `since` demande aussi l'historique (si la source le permet). */
export async function fetchPrices(inst: InstrumentRef, opts: { email?: string | null; since?: Date }): Promise<ProviderResult> {
  switch (inst.priceSource) {
    case "manual":
      return { ok: false, reason: "Valorisation manuelle : saisissez la VNI ou la valeur du relevé." };
    case "eodhd":
      if (!inst.isin) return { ok: false, reason: "ISIN manquant." };
      if (!eodhdAllowedFor(opts.email)) return { ok: false, reason: "Source VNI sous licence personnelle : non activée pour ce compte." };
      return eodhdFund(inst.isin);
    case "market":
    default: {
      if (!inst.ticker) return { ok: false, reason: "Symbole de marché manquant." };
      const y = await yahooChart(inst.ticker, opts.since);
      if (y.ok) return y;
      const f = await finnhubQuote(inst.ticker, inst.currency);
      return f ?? y;
    }
  }
}
