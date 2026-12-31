"use client";
// Fusion de deux comptes, confirmée par la seconde personne : d'abord ce qui existe des deux côtés (rien n'est réuni sans
// réponse), puis à qui appartient chaque ligne. Rien n'est écrit avant « Fusionner ».
import { useEffect, useMemo, useState } from "react";
import { thisMonth } from "@/components/couple/MonthSelect";
import OwnerPicker from "@/components/couple/OwnerPicker";
import { Rings } from "@/components/couple/Rings";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { errorOf, getJson, sendJson } from "@/lib/api";
import type { Member, Owner } from "@/lib/couple/names";
import { ymLabel } from "@/lib/couple/period";

type Kind = "asset" | "loan" | "account" | "goal" | "cost";
type Item = { id: string; kind: Exclude<Kind, "cost">; name: string; value: number | null; currency: string; owner: string; pct: number | null };
type PairRow = { kind: Kind; a: string; b: string; va?: number | null; vb?: number | null };
type Preview = { people: Member[]; members: [Member, Member]; items: Item[]; pairs: PairRow[]; /** premier mois commun (AAAA-MM) */ from: string };
const TITLE: Record<Item["kind"], string> = { asset: "Biens", loan: "Prêts", account: "Comptes", goal: "Objectifs" };
const val = (v: number | null | undefined, currency = "EUR") => (v == null ? "—" : <Amount value={v} digits={0} currency={currency} />);

export default function MergeWizard({ onDone }: { onDone: (scheduled: boolean) => void }) {
  const [d, setD] = useState<Preview | null>(null); const [err, setErr] = useState<string | null>(null);
  const [same, setSame] = useState<Record<number, boolean>>({}); const [owners, setOwners] = useState<Record<string, Owner>>({});
  const [step, setStep] = useState<"pairs" | "owners">("pairs"); const [busy, setBusy] = useState(false);
  const load = () => { setErr(null); getJson<Preview>("/api/couple/preview").then((p) => { setD(p); setStep(p.pairs.length ? "pairs" : "owners"); }).catch((e: Error) => setErr(e.message)); };
  useEffect(load, []);
  const item = useMemo(() => new Map((d?.items ?? []).map((i) => [i.id, i])), [d]);
  if (err && !d) return <ErrorState message={err} onRetry={load} />;
  if (!d) return <PageSkeleton rows={4} />;
  const [A, B] = d.members; const ring = (m: Member) => (d.people[0].id === m.id ? "a" : "b") as "a" | "b";
  const answered = d.pairs.every((_, i) => same[i] !== undefined);
  const twins = new Map(d.pairs.flatMap((p, i) => (same[i] && p.kind !== "cost" ? [[p.a, p.b] as const] : []))); const hidden = new Set(twins.values());
  const ownerOf = (i: Item): Owner => (i.id in owners ? owners[i.id] : twins.has(i.id) ? null : i.owner);
  async function merge() {
    setBusy(true); setErr(null);
    const shown = d!.items.filter((i) => !hidden.has(i.id));
    const r = await sendJson("/api/couple/merge", "POST", { pairs: d!.pairs.map((p, i) => ({ kind: p.kind, a: p.a, b: p.b, same: !!same[i] })), owners: Object.fromEntries(shown.map((i) => [i.id, ownerOf(i)])) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setErr(await errorOf(r, "Fusion impossible, rien n'a été modifié"));
    onDone(!!(await r.json().catch(() => null))?.scheduled);
  }
  const foot = (label: string, disabled: boolean, go: () => void, back?: () => void) => (
    <div className="flex flex-wrap items-center gap-3 pt-2">
      {back && <Button onClick={back} disabled={busy}>Retour</Button>}
      <Button variant="primary" onClick={go} disabled={disabled}>{label}</Button>
      {err && <span role="alert" className="text-small text-negative">{err}</span>}
    </div>
  );
  if (step === "pairs") return (
    <section aria-labelledby="h-same" className="space-y-5 max-w-2xl">
      <h2 id="h-same" className="text-h2 text-ink">Est-ce la même chose ?</h2>
      <div className="grid grid-cols-2 gap-3 text-small font-medium">{[A, B].map((m) => <span key={m.id} className="flex items-center gap-2"><Rings kind={ring(m)} size={16} />{m.name}</span>)}</div>
      <ul className="divide-y divide-line border-y border-line">
        {d.pairs.map((p, i) => {
          const a = item.get(p.a), b = item.get(p.b); const side = (x: Item | undefined, name: string, v: number | null | undefined) => <span className="min-w-0"><span className="block font-medium text-ink break-words">{x?.name ?? name}</span><span className="block text-small text-muted tabular-nums">{val(x ? x.value : v, x?.currency)}{x?.pct != null && x.pct < 100 ? ` · ${x.pct} %` : ""}</span></span>;
          return (
            <li key={i} className="py-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">{side(a, p.a, p.va)}{side(b, p.b, p.vb)}</div>
              <div role="radiogroup" aria-label={`${a?.name ?? p.a} et ${b?.name ?? p.b}`} className="grid grid-cols-2 gap-3">
                {[true, false].map((v) => <Button key={String(v)} role="radio" aria-checked={same[i] === v} variant={same[i] === v ? "primary" : "secondary"} onClick={() => setSame((s) => ({ ...s, [i]: v }))}>{v ? (p.kind === "cost" ? "La même, une fois" : "Le même") : p.kind === "cost" ? "Additionner" : "Deux différents"}</Button>)}
              </div>
            </li>
          );
        })}
      </ul>
      {foot("Continuer", !answered, () => setStep("owners"))}
    </section>
  );
  return (
    <section aria-labelledby="h-who" className="space-y-6 max-w-2xl">
      <h2 id="h-who" className="text-h2 text-ink">À qui, à partir de {ymLabel(d.from)} ?</h2>
      {(["asset", "loan", "account", "goal"] as const).map((k) => {
        const rows = d.items.filter((i) => i.kind === k && !hidden.has(i.id)); if (!rows.length) return null;
        return (
          <div key={k}><h3 className="text-small text-muted pb-1">{TITLE[k]}</h3>
            <ul className="divide-y divide-line border-y border-line">{rows.map((i) => (
              <li key={i.id} className="py-3 grid sm:grid-cols-[minmax(0,1fr)_20rem] gap-3 items-center">
                <span className="min-w-0"><span className="block font-medium text-ink break-words">{i.name}</span><span className="text-small text-muted tabular-nums">{val(i.value, i.currency)}</span></span>
                <OwnerPicker compact people={d.people} label={`À qui : ${i.name}`} value={ownerOf(i)} onChange={(o) => setOwners((x) => ({ ...x, [i.id]: o }))} />
              </li>))}</ul>
          </div>
        );
      })}
      {d.from > thisMonth() && <p className="text-small text-muted">Vous verrez dès maintenant, tous les deux, l&apos;aperçu à deux.</p>}
      {foot(busy ? "Un instant…" : d.from > thisMonth() ? `Fusionner le 1er ${ymLabel(d.from)}` : "Fusionner", busy, merge, d.pairs.length ? () => setStep("pairs") : undefined)}
    </section>
  );
}
