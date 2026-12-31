"use client";
import TaxLines from "@/components/tax/TaxLines";
import { msg } from "@/lib/i18n/tax";
import type { TaxResult } from "@/lib/tax/engine";

export function Detail({ r, section }: { r: TaxResult; section: "revenus" | "deductions" | "autres" }) {
  const lines = r.lines.filter((l) => l.section === section);
  return (
    <div className="space-y-8">
      <TaxLines lines={lines} title={section === "revenus" ? "Revenus" : section === "deductions" ? "Déductions et réductions" : "Autres taxes et prélèvements"}
        empty={section === "deductions" ? "—" : section === "autres" ? "—" : "—"} />
      {section === "revenus" && <TaxLines lines={r.lines.filter((l) => l.section === "calcul")} title={msg("tax.taxDetail.calcul_de_l_impot")} />}
    </div>
  );
}
