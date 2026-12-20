"use client";
import { useState } from "react";
import { downloadCsv } from "@/lib/csv";
import { msg } from "@/lib/i18n/settings";

// Export de toutes les données de l'utilisateur (CSV, ouvrable dans Excel)
export default function DataExport() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: "saisies" | "investissements" | "soldes") {
    setBusy(true); setError(null);
    try {
      const url = kind === "saisies" ? "/api/entries" : kind === "investissements" ? "/api/investments" : "/api/balances";
      const r = await fetch(url);
      if (!r.ok) throw new Error();
      const data: any[] = await r.json();
      if (kind === "saisies") downloadCsv("saisies.csv", [["Année", "Mois", "Groupe", "Catégorie", "Montant", "Tags"], ...data.map((e) => [e.year, e.month, e.group, e.category, e.amount, (e.tags ?? []).join(", ")])]);
      if (kind === "investissements") downloadCsv("investissements.csv", [["Date", "Ticker", "Type", "Quantité", "Prix unitaire", "Devise", "Montant"], ...data.map((t) => [t.date?.slice(0, 10), t.ticker, t.type, t.quantity, t.unitPrice, t.currency, t.amount])]);
      if (kind === "soldes") downloadCsv("soldes.csv", [["Année", "Mois", "Solde début", "Solde fin"], ...data.map((b) => [b.year, b.month, b.startBalance, b.endBalance])]);
    } catch {
      setError("L'export a échoué. Réessayez.");
    } finally { setBusy(false); }
  }

  const btn = "text-sm px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50 disabled:opacity-40";
  return (
    <section className="card p-5 space-y-3" aria-label={msg("settings.commandPalette.exporter_mes_donnees")}>
      <div>
        <h2 className="font-semibold">{msg("settings.commandPalette.exporter_mes_donnees")}</h2>
        <p className="text-sm text-gray-500">{msg("settings.dataExport.fichiers_csv_compatibles_excel")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={btn} disabled={busy} onClick={() => run("saisies")}>{msg("settings.dataExport.saisies_mensuelles")}</button>
        <button className={btn} disabled={busy} onClick={() => run("soldes")}>{msg("settings.dataExport.soldes_de_compte")}</button>
        <button className={btn} disabled={busy} onClick={() => run("investissements")}>{msg("settings.dataExport.transactions_boursieres")}</button>
      </div>
      {error && <p role="alert" className="text-sm text-negative">{error}</p>}
    </section>
  );
}
