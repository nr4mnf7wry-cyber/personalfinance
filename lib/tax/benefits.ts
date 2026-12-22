// Aide au calcul des avantages de toute nature (paramètres versionnés, aucune valeur codée en dur).
import type { TaxParam } from "@/lib/tax/params";

const v = (params: TaxParam[], key: string, year: number) => params.find((p) => p.key === key && p.incomeYear === year && (p.region ?? "") === "")?.value ?? null;

/** Voiture de société : catalogue × coefficient d'âge × 6/7 × % CO2 (min/max), avec minimum annuel, moins la contribution personnelle. */
export function companyCarBenefit(params: TaxParam[], year: number, car: { catalogueValue: number | null; firstRegistration: string | null; co2: number | null; fuel: "diesel" | "petrol" | "electric" | null; ownContribution: number | null }) {
  const keys = ["atn.car.min", "atn.car.base_pct", "atn.car.per_gram_pct", "atn.car.min_pct", "atn.car.max_pct", "atn.car.fraction", "atn.car.age_step_pct", "atn.car.age_min_pct", car.fuel === "diesel" ? "atn.car.co2ref_diesel" : "atn.car.co2ref_petrol"];
  const p = Object.fromEntries(keys.map((k) => [k, v(params, k, year)]));
  const missingParam = keys.find((k) => p[k] == null);
  if (missingParam) return { ok: false as const, reason: `Paramètre « ${missingParam} » absent pour ${year}.` };
  if (car.catalogueValue == null || car.firstRegistration == null || car.fuel == null || (car.fuel !== "electric" && car.co2 == null)) return { ok: false as const, reason: "Valeur catalogue, date de 1re immatriculation, carburant et CO2 requis." };
  const ref = p[car.fuel === "diesel" ? "atn.car.co2ref_diesel" : "atn.car.co2ref_petrol"]!;
  let pct = car.fuel === "electric" ? p["atn.car.min_pct"]! : p["atn.car.base_pct"]! + (car.co2! - ref) * p["atn.car.per_gram_pct"]!;
  pct = Math.min(Math.max(pct, p["atn.car.min_pct"]!), p["atn.car.max_pct"]!);
  const reg = new Date(car.firstRegistration);
  const months = (year - reg.getFullYear()) * 12 + (6 - reg.getMonth()); // âge au milieu de l'année (approximation)
  const startedYears = Math.max(Math.ceil(months / 12) - 1, 0);
  const coef = Math.max(100 - startedYears * p["atn.car.age_step_pct"]!, p["atn.car.age_min_pct"]!);
  const raw = car.catalogueValue * coef / 100 * p["atn.car.fraction"]! * pct / 100;
  const value = Math.max(Math.max(raw, p["atn.car.min"]!) - (car.ownContribution ?? 0), 0);
  return { ok: true as const, value: Math.round(value * 100) / 100, pct, coef, rule: `${car.catalogueValue} € × ${coef} % × 6/7 × ${pct.toFixed(1)} % (minimum ${p["atn.car.min"]} €) − contribution personnelle` };
}
