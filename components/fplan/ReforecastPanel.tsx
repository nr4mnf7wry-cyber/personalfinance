"use client";
// Suivi de l'année en cours : re-forecast (le plan d'origine reste intact) et comparaison « Plan · Re-forecast · Réel »
// par groupe pour l'année. Monté seulement sur le plan de l'année courante quand une version active existe.
import { useState } from "react";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import { useToast } from "@/components/ui/Toast";
import { usePlanVersions } from "@/lib/hooks/usePlanVersions";

const GROUP_LABEL: Record<string, string> = { "group:revenus": "Revenus", "group:fixes": "Charges fixes", "group:variables": "Charges variables", "group:projets": "Projets", capacity: "Capacité d'épargne" };

export default function ReforecastPanel({ year }: { year: number }) {
  const v = usePlanVersions(year);
  const toast = useToast();
  const [open, setOpen] = useState(false);
  if (!v.plan) return null;
  const rows = (v.comparison ?? []).filter((r) => GROUP_LABEL[r.key]);
  const run = async () => {
    const r = await v.reforecast();
    if (r?.ok) toast("Re-forecast enregistré", "success");
    else toast(r?.blocked?.length ? "Re-forecast bloqué par des contrôles en erreur" : "Re-forecast impossible pour l'instant", "error");
  };
  const cell = (n: number | null) => (n == null ? "—" : <Amount value={n} digits={0} />);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Plan · Re-forecast · Réel</Button>
        {v.canReforecast && <Button size="sm" variant="secondary" disabled={v.busy} onClick={run}>{v.busy ? "Re-forecast…" : "Re-forecast"}</Button>}
      </div>
      <Drawer open={open} title={`Plan ${year} · Re-forecast · Réel`} onClose={() => setOpen(false)}>
        {v.error ? <p className="text-small text-negative">{String(v.error)}</p> : (
          <table className="w-full text-small tabular-nums">
            <thead><tr className="text-caption text-muted"><th className="text-left font-normal py-1.5"></th><th className="text-right font-normal">Plan</th><th className="text-right font-normal">Re-forecast</th><th className="text-right font-normal">Réel</th><th className="text-right font-normal">Écart réel</th></tr></thead>
            <tbody>
              {rows.map((r) => { const c = r.years.find((x) => x.year === year); return (
                <tr key={r.key} className="border-t border-line"><td className="py-2">{GROUP_LABEL[r.key]}</td><td className="text-right">{cell(c?.plan ?? null)}</td>
                  <td className="text-right">{cell(c?.reforecast ?? null)}</td><td className="text-right">{cell(c?.actual ?? null)}</td><td className="text-right">{cell(c?.deltaActual ?? null)}</td></tr>); })}
            </tbody>
          </table>
        )}
        {!v.latestReforecast && <p className="text-caption text-muted mt-3">Aucun re-forecast enregistré.</p>}
      </Drawer>
    </>
  );
}
