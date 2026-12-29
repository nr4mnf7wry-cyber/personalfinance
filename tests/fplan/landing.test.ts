// Atterrissage N : chaque méthode aux mois 3, 6, 10 et 12, mois incomplets, première année, ponctuels.
import { describe, expect, it } from "vitest";
import { landing } from "@/lib/fplan/landing";
import type { LandingMethod, MonthActual, PlanLine, ScheduleItem } from "@/lib/fplan/types";

const settings = { runRateMonths: 3, incompleteMonths: "exclude" as const, seasonality: true };
const line = (method: LandingMethod): PlanLine => ({ key: "var:cat:Courses", group: "variables", label: "Courses", method, phasing: { kind: "even" }, source: { kind: "category", id: "Courses" } });
const months = (year: number, f: (m: number) => number | null, complete = (_m: number) => true): MonthActual[] =>
  Array.from({ length: 12 }, (_, i) => ({ year, month: i + 1, amount: f(i + 1), complete: complete(i + 1) }));
// N-1 : 100 × mois (janv. 100 … déc. 1 200) ; N : 110 % de N-1
const N1 = months(2025, (m) => 100 * m);
const N = months(2026, (m) => 110 * m);
const sumN1 = (from: number, to: number) => { let s = 0; for (let m = from; m <= to; m++) s += 100 * m; return s; };
const sumN = (to: number) => sumN1(1, to) * 1.1;

describe("landing — chaque méthode aux mois 3, 6, 10, 12", () => {
  for (const M of [3, 6, 10, 12]) {
    const asOf = { year: 2026, month: M };
    const actN = N.filter((a) => a.month <= M);
    it(`last_year M=${M}`, () => {
      const r = landing(line("last_year"), N1, actN, [], asOf, settings);
      expect(r.ytd).toBeCloseTo(sumN(M), 2);
      expect(r.remaining).toBeCloseTo(sumN1(M + 1, 12), 2);
      expect(r.landing).toBeCloseTo(sumN(M) + sumN1(M + 1, 12), 2);
      expect(r.incomplete).toBe(false);
    });
    it(`seasonal M=${M}`, () => {
      const r = landing(line("seasonal"), N1, actN, [], asOf, settings);
      expect(r.remaining).toBeCloseTo(sumN1(M + 1, 12) * 1.1, 2);
      expect(r.landing).toBeCloseTo(sumN(12), 2);
      if (M < 12) expect(r.explain.steps.find((s) => s.label.startsWith("Ratio"))?.value).toBeCloseTo(1.1, 4);
      else expect(r.remaining).toBe(0); // décembre clôturé : rien à prévoir
    });
    it(`run_rate M=${M}`, () => {
      const r = landing(line("run_rate"), N1, actN, [], asOf, settings);
      const avg = (110 * (M + M - 1 + M - 2)) / 3;
      expect(r.remaining).toBeCloseTo(avg * (12 - M), 2);
      expect(r.explain.monthsUsed).toEqual(M === 12 ? [] : [M, M - 1, M - 2].map((m) => `2026-${String(m).padStart(2, "0")}`));
    });
    it(`schedule M=${M}`, () => {
      const sched: ScheduleItem[] = Array.from({ length: 12 }, (_, i) => ({ year: 2026, month: i + 1, amount: 50, kind: "recurring" }));
      const r = landing(line("schedule"), N1, actN, sched, asOf, settings);
      expect(r.remaining).toBe(50 * (12 - M));
    });
    it(`manual M=${M}`, () => {
      const r = landing(line("manual"), N1, actN, [], asOf, settings, 777);
      expect(r.remaining).toBe(M === 12 ? 0 : 777);
      const none = landing(line("manual"), N1, actN, [], asOf, settings);
      if (M < 12) { expect(none.landing).toBeNull(); expect(none.explain.flags).toContain("manual_missing"); }
      else expect(none.landing).toBeCloseTo(sumN(12), 2);
    });
  }
});

describe("landing — mois incomplets et manquants", () => {
  const asOf = { year: 2026, month: 6 };
  it("mois incomplet exclu de la moyenne (exclude) et signalé", () => {
    const act = months(2026, (m) => (m <= 6 ? 100 : null), (m) => m !== 6).filter((a) => a.month <= 6);
    const r = landing(line("run_rate"), [], act, [], asOf, settings);
    expect(r.incomplete).toBe(true);
    expect(r.explain.flags).toContain("incomplete:2026-06");
    expect(r.explain.monthsUsed).toEqual(["2026-05", "2026-04", "2026-03"]);
    expect(r.ytd).toBe(600); // le réel du mois incomplet reste dans le YTD
  });
  it("flag_only : mois incomplet gardé dans la moyenne mais signalé", () => {
    const act = months(2026, (m) => (m === 6 ? 400 : 100), (m) => m !== 6).filter((a) => a.month <= 6);
    const r = landing(line("run_rate"), [], act, [], asOf, { ...settings, incompleteMonths: "flag_only" });
    expect(r.remaining).toBeCloseTo(((400 + 100 + 100) / 3) * 6, 2);
    expect(r.incomplete).toBe(true);
  });
  it("mois YTD manquant (null) estimé, jamais compté 0", () => {
    const act = months(2026, (m) => (m === 2 ? null : 100)).filter((a) => a.month <= 6);
    const r = landing(line("run_rate"), [], act, [], asOf, settings);
    expect(r.ytd).toBe(500);
    expect(r.remaining).toBe(700); // 6 mois à venir + février manquant, à 100
    expect(r.explain.flags).toContain("missing_month:2026-02");
  });
  it("aucune donnée → null, jamais 0", () => {
    const r = landing(line("run_rate"), [], [], [], asOf, settings);
    expect(r.ytd).toBeNull(); expect(r.landing).toBeNull(); expect(r.explain.flags).toContain("no_data");
  });
  it("seasonal : mois de l'an passé manquant complété par le rythme moyen et signalé", () => {
    const n1 = N1.map((a) => (a.month === 9 ? { ...a, amount: null } : a));
    const r = landing(line("seasonal"), n1, N.filter((a) => a.month <= 6), [], asOf, settings);
    expect(r.explain.flags).toContain("filled_run_rate:2025-09");
    expect(r.incomplete).toBe(true);
    const avg = (110 * (6 + 5 + 4)) / 3;
    expect(r.remaining).toBeCloseTo((sumN1(7, 12) - 900) * 1.1 + avg, 2);
  });
});

describe("landing — première année (pas de N-1)", () => {
  for (const method of ["seasonal", "last_year"] as const) {
    for (const M of [3, 6, 10]) {
      it(`${method} M=${M} → rythme moyen signalé`, () => {
        const r = landing(line(method), [], N.filter((a) => a.month <= M), [], { year: 2026, month: M }, settings);
        expect(r.fallback).toBe("run_rate_first_year");
        expect(r.method).toBe("run_rate");
        expect(r.explain.flags).toContain("run_rate_first_year");
        expect(r.remaining).toBeCloseTo(((110 * (3 * M - 3)) / 3) * (12 - M), 2);
      });
    }
  }
  it("saisonnalité désactivée → rythme moyen signalé", () => {
    const r = landing(line("seasonal"), N1, N.filter((a) => a.month <= 6), [], { year: 2026, month: 6 }, { ...settings, seasonality: false });
    expect(r.method).toBe("run_rate"); expect(r.explain.flags).toContain("seasonality_off");
  });
});

describe("landing — ponctuels : ajoutés en plus, jamais moyennés", () => {
  const flat = (y: number) => months(y, () => 100);
  it("ponctuel futur ajouté en plus de l'estimation", () => {
    const sched: ScheduleItem[] = [{ year: 2026, month: 11, amount: 2000, label: "Voyage" }];
    for (const method of ["run_rate", "seasonal", "last_year"] as const) {
      const r = landing(line(method), flat(2025), flat(2026).filter((a) => a.month <= 6), sched, { year: 2026, month: 6 }, settings);
      expect(r.remaining).toBeCloseTo(600 + 2000, 2);
      expect(r.oneOffs).toBe(2000);
    }
  });
  it("ponctuel passé retiré de la base de la moyenne (le réel le contient)", () => {
    const act = flat(2026).filter((a) => a.month <= 6).map((a) => (a.month === 6 ? { ...a, amount: 1100 } : a));
    const sched: ScheduleItem[] = [{ year: 2026, month: 6, amount: 1000 }];
    const r = landing(line("run_rate"), [], act, sched, { year: 2026, month: 6 }, settings);
    expect(r.ytd).toBe(1600);
    expect(r.remaining).toBe(600); // moyenne 100, pas (1100+100+100)/3
  });
  it("ponctuel de l'an passé jamais repris (last_year)", () => {
    const n1 = flat(2025).map((a) => (a.month === 11 ? { ...a, amount: 5100 } : a));
    const r = landing(line("last_year"), n1, flat(2026).filter((a) => a.month <= 6), [{ year: 2025, month: 11, amount: 5000 }], { year: 2026, month: 6 }, settings);
    expect(r.remaining).toBe(600);
  });
});

describe("atterrissage des revenus saisis (retour utilisateur 29/12)", () => {
  const rev: PlanLine = { key: "rev:cat:Salaire", group: "revenus", label: "Salaire", method: "schedule", phasing: { kind: "even" }, source: { kind: "category", id: "Salaire" } };
  const S = { runRateMonths: 3, incompleteMonths: "exclude" as const, seasonality: true };
  it("« échéancier » sans échéance : décembre et le mois non rempli sont estimés, jamais 0", () => {
    // 2026 : salaire saisi de janvier à octobre sauf août (non rempli) ; novembre = dernier mois clos
    const n = Array.from({ length: 11 }, (_, i) => ({ year: 2026, month: i + 1, amount: i + 1 === 8 ? null : 3000, complete: i + 1 !== 8 }));
    const r = landing(rev, [], n, [], { year: 2026, month: 11 }, S);
    expect(r.ytd).toBe(30000);            // 10 mois saisis
    expect(r.remaining).toBe(6000);       // août + décembre au rythme moyen (3 000)
    expect(r.landing).toBe(36000);
    expect(r.explain.flags).toContain("schedule_empty_run_rate");
  });
});
