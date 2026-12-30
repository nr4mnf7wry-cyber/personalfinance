// Plan pluriannuel — saisie d'une cellule de la grille (pur, testé : tests/fplan/cells.test.ts).
//  « 1 250 », « 1.250,50 », « 1250.5 »     → montant (format fr-BE : espace ou point = milliers, virgule = décimales)
//  « =1250 », « =-300 »                     → montant (signe permis : remboursement)
//  « +3% », « -5 % », « +2,5 % »            → référence × (1 ± p %)
//  « ×1,02 », « x1.02 », « *1.02 »          → référence × facteur
//  « +250 », « -250 »                       → référence ± montant
//  « =ref », « =réf », « =référence »       → référence ; « =n-1 » → réel N-1
//  « » (vide)                               → null (revenir à la référence)
//  Autre chose → { error } ; référence (ou N-1) inconnue pour une saisie relative → { error } (jamais 0 par défaut).
import { r2 } from "@/lib/num";

export type CellParse = number | null | { error: string };
export const isParseError = (x: CellParse): x is { error: string } => typeof x === "object" && x !== null;

/** Nombre au format fr-BE ou international ; null si invalide. */
export function parseAmount(raw: string): number | null {
  let t = raw.replace(/[\s\u00a0\u202f€]/g, "").replace(/^\u2212/, "-");
  if (!/^-?[0-9.,]+$/.test(t) || !/[0-9]/.test(t)) return null;
  const neg = t.startsWith("-"); if (neg) t = t.slice(1);
  const lastDot = t.lastIndexOf("."), lastComma = t.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // les deux : le dernier séparateur est la décimale
    const dec = lastDot > lastComma ? "." : ","; const th = dec === "." ? "," : ".";
    const [int, frac, ...rest] = t.split(dec); if (rest.length) return null;
    if (!/^\d{1,3}([.,]\d{3})*$/.test(int) || int.includes(dec)) return null;
    t = int.split(th).join("") + "." + frac;
  } else if (lastComma >= 0) {
    const parts = t.split(",");
    if (parts.length > 2) { if (!/^\d{1,3}(,\d{3})+$/.test(t)) return null; t = parts.join(""); } else t = parts.join(".");
  } else if (lastDot >= 0) {
    const parts = t.split(".");
    // « 1.250 » ou « 1.250.000 » : points de milliers (fr-BE) ; « 1250.5 » : décimale
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = parts.join("");
    else if (parts.length > 2) return null;
  }
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? (neg ? -v : v) : null;
}

/** Pourcentage tapé : « 2,5 », « -10 % », « 1.125 » (le point est toujours une décimale) ; null si vide ou invalide. */
export function parsePct(raw: string): number | null {
  const t = raw.replace(/[\s\u00a0\u202f%]/g, "").replace(/^\u2212/, "-").replace(",", ".");
  return /^[-+]?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

export function parseCellInput(input: string, ref: number | null, nMinus1: number | null): CellParse {
  const s = input.trim().replace(/\u2212/g, "-");
  if (!s) return null;
  const needRef = (f: (r: number) => number): CellParse => (ref == null ? { error: "Référence inconnue" } : r2(f(ref)));
  const low = s.toLowerCase().replace(/\s/g, "");
  if (["=ref", "=réf", "=reference", "=référence"].includes(low)) return ref;
  if (low === "=n-1") return nMinus1 == null ? { error: "Réel N-1 inconnu" } : nMinus1;
  let m = /^([+-])\s*([0-9.,\s]+)\s*%$/.exec(s);
  if (m) { const p = parseAmount(m[2]); if (p == null) return { error: "Pourcentage invalide" }; return needRef((r) => r * (1 + (m![1] === "-" ? -p : p) / 100)); }
  m = /^[×x*X]\s*([0-9.,\s]+)$/.exec(s);
  if (m) { const f = parseAmount(m[1]); if (f == null) return { error: "Facteur invalide" }; return needRef((r) => r * f); }
  m = /^([+-])\s*([0-9.,\s]+)$/.exec(s);
  if (m) { const a = parseAmount(m[2]); if (a == null) return { error: "Montant invalide" }; return needRef((r) => r + (m![1] === "-" ? -a : a)); }
  m = /^=\s*(-?[0-9.,\s]+)$/.exec(s);
  const v = parseAmount(m ? m[1] : s);
  return v == null ? { error: "Saisie non reconnue" } : r2(v);
}
