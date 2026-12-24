"use client";
import { useEffect, useState } from "react";
import DashboardSimulator from "@/components/planning/DashboardSimulator";
import MonteCarloClient from "@/components/planning/MonteCarloClient";
import { msg } from "@/lib/i18n/planning";

// Projection probabiliste (éventail, jalons) par défaut ; la projection simple reste disponible.
export default function SimulatorTabs() {
  const [mode, setMode] = useState<"simple" | "mc">("mc");
  useEffect(() => { if (new URLSearchParams(window.location.search).get("mode") === "simple") setMode("simple"); }, []);
  const pick = (m: "simple" | "mc") => {
    setMode(m);
    const u = new URL(window.location.href); u.searchParams.set("mode", m === "mc" ? "probabiliste" : "simple"); window.history.replaceState(window.history.state, "", u.toString());
  };
  return (
    <div>
      <div role="radiogroup" aria-label={msg("planning.simulatorTabs.type_de_projection")} className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-surface text-sm mb-6">
        <button role="radio" aria-checked={mode === "simple"} onClick={() => pick("simple")} className={`px-3 py-1.5 rounded-md ${mode === "simple" ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}>{msg("planning.simulatorTabs.projection_simple")}</button>
        <button role="radio" aria-checked={mode === "mc"} onClick={() => pick("mc")} className={`px-3 py-1.5 rounded-md ${mode === "mc" ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}>{msg("planning.simulatorTabs.probabiliste_monte_carlo")}</button>
      </div>
      {mode === "simple" ? <DashboardSimulator /> : <MonteCarloClient />}
    </div>
  );
}
