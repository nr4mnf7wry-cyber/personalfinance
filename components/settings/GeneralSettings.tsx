"use client";
import { useSession } from "next-auth/react";
import { useReduceMotion } from "@/lib/hooks/useReduceMotion";
import { useThemeMode, type ThemeMode } from "@/lib/hooks/useThemeMode";
import { msg } from "@/lib/i18n/settings";

export default function GeneralSettings() {
  const { data } = useSession();
  return (
    <div className="max-w-3xl border-b border-line">
      <section className="form-section">
        <div className="form-section-head"><h2 className="text-sm font-semibold text-ink">{msg("settings.accountsClient.compte")}</h2></div>
        <p className="text-sm text-ink">{data?.user?.email ?? "—"}</p>
      </section>
      <ThemeSetting />
      <MotionSetting />
    </div>
  );
}

function MotionSetting() {
  const [on, set] = useReduceMotion();
  return (
    <section className="form-section">
      <div className="form-section-head"><h2 className="text-sm font-semibold text-ink" id="motion-h">Animations</h2></div>
      <label className="flex items-center gap-3 text-sm text-ink">
        <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="w-4 h-4" aria-describedby="motion-h" />
        {msg("settings.generalSettings.reduire_les_animations")}
      </label>
    </section>
  );
}

function ThemeSetting() {
  const [mode, set] = useThemeMode();
  const opts: [ThemeMode, string][] = [["light", "Clair"], ["dark", "Sombre"], ["system", "Comme l'appareil"]];
  return (
    <section className="form-section">
      <div className="form-section-head"><h2 className="text-sm font-semibold text-ink">Apparence</h2></div>
      <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
        <legend className="sr-only">Apparence</legend>
        {opts.map(([v, l]) => (
          <label key={v} className="flex items-center gap-2 text-sm text-ink cursor-pointer">
            <input type="radio" name="theme" checked={mode === v} onChange={() => set(v)} className="w-4 h-4 accent-[var(--accent)]" />{l}
          </label>
        ))}
      </fieldset>
    </section>
  );
}
