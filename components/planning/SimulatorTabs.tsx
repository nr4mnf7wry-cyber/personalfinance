"use client";
import { useEffect, useRef, useState } from "react";
import PlanProjection from "@/components/plan/PlanProjection";
import DashboardSimulator from "@/components/planning/DashboardSimulator";
import MonteCarloClient from "@/components/planning/MonteCarloClient";
import { PageSkeleton } from "@/components/ui/States";
import { useActivePlan } from "@/lib/hooks/useActivePlan";
import { activeVersion } from "@/lib/hooks/usePlanData";
import { msg } from "@/lib/i18n/planning";

type Mode = "plan" | "simple" | "mc";
const PARAM: Record<Mode, string> = { plan: "plan", simple: "simple", mc: "probabiliste" };

// « Selon le plan » par défaut quand un plan actif existe (cette année ou l'an prochain) ; sinon la projection probabiliste.
// Projection simple et probabiliste restent disponibles.
export default function SimulatorTabs() {
  const [mode, setMode] = useState<Mode | null>(null); // décidé dès que les versions du plan sont connues
  const chosen = useRef(false);
  const Y = new Date().getFullYear();
  const { versions } = useActivePlan(Y);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("mode");
    const fromUrl = (Object.keys(PARAM) as Mode[]).find((k) => PARAM[k] === q);
    if (fromUrl) { chosen.current = true; setMode(fromUrl); }
  }, []);
  useEffect(() => {
    if (chosen.current || !versions) return;
    setMode(activeVersion(versions, Y) || activeVersion(versions, Y + 1) ? "plan" : "mc");
  }, [versions, Y]);
  const pick = (m: Mode) => {
    chosen.current = true; setMode(m);
    const u = new URL(window.location.href); u.searchParams.set("mode", PARAM[m]); window.history.replaceState(window.history.state, "", u.toString());
  };
  const tab = (m: Mode, label: string) => (
    <button role="radio" aria-checked={mode === m} onClick={() => pick(m)} className={`px-3 py-1.5 rounded-md ${mode === m ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}>{label}</button>
  );
  return (
    <div>
      <div role="radiogroup" aria-label={msg("planning.simulatorTabs.type_de_projection")} className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-surface text-sm mb-6">
        {tab("plan", "Selon le plan")}
        {tab("simple", msg("planning.simulatorTabs.projection_simple"))}
        {tab("mc", msg("planning.simulatorTabs.probabiliste_monte_carlo"))}
      </div>
      {mode == null ? <PageSkeleton rows={3} /> : mode === "plan" ? <PlanProjection /> : mode === "simple" ? <DashboardSimulator /> : <MonteCarloClient />}
    </div>
  );
}
