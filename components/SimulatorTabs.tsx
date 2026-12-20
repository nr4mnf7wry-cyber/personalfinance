"use client";
import { useEffect, useState } from "react";
import DashboardSimulator from "@/components/DashboardSimulator";
import MonteCarloClient from "@/components/MonteCarloClient";

// Le simulateur existant est conservé (projection simple) ; Monte Carlo l'étend.
export default function SimulatorTabs() {
  const [mode, setMode] = useState<"simple" | "mc">("simple");
  useEffect(() => { if (new URLSearchParams(window.location.search).get("mode") === "probabiliste") setMode("mc"); }, []);
  const pick = (m: "simple" | "mc") => {
    setMode(m);
    const u = new URL(window.location.href); u.searchParams.set("mode", m === "mc" ? "probabiliste" : "simple"); window.history.replaceState(window.history.state, "", u.toString());
  };
  return (
    <div>
      <div role="radiogroup" aria-label="Type de projection" className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-surface text-sm mb-6">
        <button role="radio" aria-checked={mode === "simple"} onClick={() => pick("simple")} className={`px-3 py-1.5 rounded-md ${mode === "simple" ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>Projection simple</button>
        <button role="radio" aria-checked={mode === "mc"} onClick={() => pick("mc")} className={`px-3 py-1.5 rounded-md ${mode === "mc" ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>Probabiliste (Monte Carlo)</button>
      </div>
      {mode === "simple" ? <DashboardSimulator /> : <MonteCarloClient />}
    </div>
  );
}
