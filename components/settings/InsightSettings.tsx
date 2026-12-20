"use client";
import { Note } from "@/components/help/Help";
import { PageSkeleton } from "@/components/ui/States";
import { RULES, ruleConfig } from "@/lib/finance/insightsEngine";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { msg } from "@/lib/i18n/settings";

export default function InsightSettings() {
  const { prefs, ready, update } = usePreferences();
  if (!ready) return <PageSkeleton rows={6} />;
  const set = (k: string, patch: Record<string, any>) => update({ insightRules: { ...(prefs.insightRules ?? {}), [k]: { ...(prefs.insightRules?.[k] ?? {}), ...patch } } });
  const num = "w-20 text-sm border border-gray-300 rounded-lg px-2 py-1 tabular-nums";
  return (
    <div className="max-w-3xl space-y-4">
      <Note>{msg("settings.insightSettings.signaux_affiches_sur_la")}</Note>
      <ul className="card divide-y divide-line">
        {Object.entries(RULES).map(([k, r]) => {
          const c = ruleConfig(k, prefs.insightRules as any);
          return (
            <li key={k} className="px-5 py-4 flex flex-wrap items-start justify-between gap-3">
              <label className="flex items-start gap-3 flex-1 min-w-[220px]">
                <input type="checkbox" className="mt-1 w-4 h-4 accent-[var(--accent)]" checked={c.enabled} onChange={(e) => set(k, { enabled: e.target.checked })} />
                <span><span className="text-sm font-medium text-ink">{r.label}</span><span className="block text-xs text-muted">{r.description}</span></span>
              </label>
              <div className="flex flex-wrap gap-3 text-xs text-muted">
                {r.defaults.threshold != null && <label className="flex items-center gap-1.5">X <input type="number" min="0" className={num} value={c.threshold} onChange={(e) => set(k, { threshold: Number(e.target.value) || 0 })} /> {k === "allocation_drift" ? "pt" : "%"}</label>}
                {r.defaults.months != null && <label className="flex items-center gap-1.5">N <input type="number" min="1" max="24" className={num} value={c.months} onChange={(e) => set(k, { months: Math.max(1, Number(e.target.value) || 1) })} />{msg("settings.insightSettings.mois")}</label>}
                {r.defaults.days != null && <label className="flex items-center gap-1.5">N <input type="number" min="1" max="365" className={num} value={c.days} onChange={(e) => set(k, { days: Math.max(1, Number(e.target.value) || 1) })} />{msg("settings.insightSettings.jours")}</label>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
