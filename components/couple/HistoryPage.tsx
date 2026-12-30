"use client";
// Historique du compte à deux : qui a changé quoi, quand. Écrit automatiquement par le serveur (lib/server/history.ts).
import { useCallback, useEffect, useState } from "react";
import { Rings, useRing } from "@/components/couple/Rings";
import Button from "@/components/ui/Button";
import PageHeader from "@/components/ui/PageHeader";
import Segmented from "@/components/ui/Segmented";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/ui/States";
import { getJson } from "@/lib/api";
import { useCouple } from "@/lib/couple/client";
import { formatEur, formatNumber } from "@/lib/format";

type Change = { f: string; from: unknown; to: unknown; t: string };
type Row = { id: string; at: string; actorId: string; model: string; action: "create" | "update" | "delete" | "auto"; label: string; changes: Change[] };
const ACTION = { create: "ajout", update: "modification", delete: "suppression", auto: "report automatique" } as const;
const WORDS: Record<string, string> = { revenus: "Revenus", fixes: "Charges fixes", variables: "Variables", epargne: "Épargne", active: "Actif", draft: "Brouillon", archived: "Archivé", monthly: "Mensuelle", quarterly: "Trimestrielle", yearly: "Annuelle", essentiel: "Essentiel", plaisir: "Plaisir", culture: "Culture", imprevu: "Imprévu" };

export default function HistoryPage() {
  const { members, nameOf } = useCouple(); const ring = useRing();
  const [who, setWho] = useState("tous"); const [rows, setRows] = useState<Row[] | null>(null); const [more, setMore] = useState(false); const [err, setErr] = useState<string | null>(null);
  const load = useCallback((before?: string) => getJson<{ rows: Row[]; more: boolean }>(`/api/couple/history?${new URLSearchParams({ ...(who !== "tous" ? { who } : {}), ...(before ? { before } : {}) })}`)
    .then((d) => { setRows((r) => (before ? [...(r ?? []), ...d.rows] : d.rows)); setMore(d.more); setErr(null); }).catch((e: Error) => setErr(e.message)), [who]);
  useEffect(() => { setRows(null); load(); }, [load]);
  const show = (v: unknown, t: string): React.ReactNode => {
    if (v == null || v === "") return t === "owner" ? "À deux" : "—";
    if (t === "eur") return <span className="money">{formatEur(Number(v), 2)}</span>;
    if (t === "num") return <span className="money">{formatNumber(Number(v), 4)}</span>;
    if (t === "pct") return `${formatNumber(Number(v), 2)} %`;
    if (t === "date") return new Date(String(v)).toLocaleDateString("fr-BE", { day: "numeric", month: "short", year: "numeric" });
    if (t === "bool") return v ? "Oui" : "Non";
    return t === "owner" ? nameOf(String(v)) ?? "—" : WORDS[String(v)] ?? String(v);
  };
  const days = new Map<string, Row[]>();
  for (const r of rows ?? []) { const d = new Date(r.at).toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); days.set(d, [...(days.get(d) ?? []), r]); }
  return (
    <div className="space-y-6">
      <PageHeader title="Historique" back={{ href: "/parametres/foyer", label: "Compte à deux" }}>
        {members && <Segmented label="Qui" value={who} onChange={setWho} items={[{ id: "tous", label: "Tous" }, ...members.map((m) => ({ id: m.id, label: m.name }))]} />}
      </PageHeader>
      {err ? <ErrorState message={err} onRetry={() => load()} /> : !rows ? <PageSkeleton rows={6} /> : !rows.length ? <EmptyState title="Aucune modification" /> : (
        <div className="space-y-8 max-w-3xl">
          {Array.from(days.entries()).map(([day, list]) => (
            <section key={day} aria-label={day}><h2 className="text-small text-muted pb-1 first-letter:uppercase">{day}</h2>
              <ul className="divide-y divide-line border-y border-line">{list.map((r) => (
                <li key={r.id} className="log-row">
                  <span className="log-who">{r.action === "auto" ? <span className="text-muted">Automatique</span> : <><Rings kind={ring(r.actorId)} size={16} />{nameOf(r.actorId) ?? "—"}</>}</span>
                  <span className="min-w-0"><span className="font-medium text-ink break-words">{r.label}</span> <span className="text-muted">{ACTION[r.action]}</span>
                    {r.changes.length > 0 && <span className="log-changes">{r.changes.map((c, i) => <span key={i}>{c.f} {r.action === "update" ? <><s>{show(c.from, c.t)}</s> <span aria-label="devient">→</span> <b>{show(c.to, c.t)}</b></> : <b>{show(r.action === "delete" ? c.from : c.to, c.t)}</b>}</span>)}</span>}</span>
                  <time dateTime={r.at} className="text-small text-muted tabular-nums">{new Date(r.at).toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit" })}</time>
                </li>))}</ul>
            </section>
          ))}
          {more && <Button onClick={() => load(rows[rows.length - 1].at)}>Plus ancien</Button>}
        </div>
      )}
    </div>
  );
}
