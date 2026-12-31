"use client";
// Paramètres › Compte à deux : proposer, rejoindre, confirmer la fusion ; puis historique et séparation.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import MergeWizard from "@/components/couple/MergeWizard";
import MonthSelect, { thisMonth } from "@/components/couple/MonthSelect";
import { Rings } from "@/components/couple/Rings";
import TaxAsk from "@/components/tax/TaxAsk";
import Button, { buttonClass } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { errorOf, getJson, sendJson } from "@/lib/api";
import { chooseLens } from "@/lib/couple/client";
import type { Member } from "@/lib/couple/names";
import { ymLabel } from "@/lib/couple/period";

export type CoupleState = { me: string; name: string; members: Member[] | null; spaceId: string | null; since: string | null; /** premier mois commun (AAAA-MM) */ from: string | null; toCheck: { kind: string; a: string; b: string }[] | null;
  household: { people: Member[]; requestedBy: string | null; from: string | null; /** confirmée pour une date future */ confirmed: boolean } | null };
/** Nouveau compte affiché : la page est rechargée en entier, aucune donnée de l'ancien compte ne reste à l'écran. */
const restart = (href: string) => { window.location.assign(href); };

export default function CoupleSettings({ onChange }: { onChange?: (s: CoupleState) => void }) {
  const [s, setS] = useState<CoupleState | null>(null); const [invite, setInvite] = useState<string | null>(null); const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const confirm = useConfirm(); const toast = useToast();
  const [from, setFrom] = useState(thisMonth); const [editing, setEditing] = useState(false);
  const load = useCallback(async () => {
    try {
      const [c, h] = await Promise.all([getJson<CoupleState>("/api/couple"), getJson<{ household: { invites: { code: string }[] } | null }>("/api/household")]);
      setS(c); setInvite(h.household?.invites[0]?.code ?? null); setErr(null); onChange?.(c);
    } catch (e) { setErr((e as Error).message); }
  }, [onChange]);
  useEffect(() => { load(); }, [load]);
  // En attente de l'autre personne : la page suit sa réponse sans être rechargée
  const waiting = !!s && !s.members && !!s.household?.requestedBy && s.household.requestedBy === s.me && !s.household.confirmed;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => { if (document.visibilityState !== "visible") return;
      fetch("/api/couple").then((r) => (r.ok ? r.json() : null)).then((c: CoupleState | null) => { if (!c) return; if (c.members) restart("/input"); else if (JSON.stringify(c.household) !== JSON.stringify(s?.household)) load(); }).catch(() => {}); }, 10_000);
    return () => clearInterval(t);
  }, [waiting, s, load]);
  const act = async (r: Promise<Response>, ok?: () => void) => { setBusy(true); setErr(null); const x = await r.catch(() => null); setBusy(false); if (!x?.ok) return setErr(await errorOf(x)); if (ok) ok(); else load(); };
  if (!s) return err ? <ErrorState message={err} onRetry={load} /> : <PageSkeleton rows={3} />;
  const start = () => act(sendJson("/api/couple", "POST", { action: "start", from })); const cancel = () => act(sendJson("/api/couple", "POST", { action: "cancel" }));
  const alert = err && <p role="alert" className="text-small text-negative">{err}</p>;

  if (s.members) return (
    <section aria-label="Compte à deux" className="couple-card">
      <div className="flex items-center gap-4"><Rings kind="both" size={44} /><div><h2 className="text-h2 text-ink">{s.members.map((m) => m.name).join(" et ")}</h2>{s.from && !editing && <p className="text-small text-muted">Depuis {ymLabel(s.from)} · <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => { setFrom(s.from!); setEditing(true); }}>Changer</button></p>}</div></div>
      {editing && <div className="flex flex-wrap items-end gap-3"><MonthSelect id="couple-from" label="À partir de" value={from} onChange={setFrom} />
        <Button variant="primary" disabled={busy} onClick={() => act(sendJson("/api/couple", "POST", { action: "date", from }), () => restart("/parametres/foyer"))}>Enregistrer</Button><Button onClick={() => setEditing(false)}>Annuler</Button></div>}
      {s.toCheck && s.toCheck.length > 0 && <div className="text-small space-y-2"><p className="font-medium text-warning">Peut-être comptés deux fois</p>
        <ul>{s.toCheck.map((x, i) => <li key={i}>{x.a}{x.b !== x.a && ` et ${x.b}`}</li>)}</ul><Button size="sm" disabled={busy} onClick={() => act(sendJson("/api/couple", "POST", { action: "checked" }))}>C&apos;est vérifié</Button></div>}
      <div className="flex flex-wrap gap-3">
        <Link href="/dashboard/avant-apres" className={buttonClass("primary")}>Avant / après</Link>
        <Link href="/parametres/historique" className={buttonClass("secondary")}>Historique</Link>
        <Button disabled={busy} onClick={async () => {
          if (!(await confirm({ title: "Séparer le compte à deux ?", message: "Chacun retrouve un compte personnel : ses dépenses d'avant, ce qui est à lui en entier, et la moitié du commun.", confirmLabel: "Séparer", danger: true }))) return;
          act(sendJson("/api/couple/separate", "POST"), () => restart("/parametres/foyer"));
        }}>Séparer</Button>
      </div><TaxAsk full />{alert}
    </section>
  );
  // Fusion confirmée pour une date future : chacun reste dans son compte jusque-là
  if (s.household?.confirmed && s.household.from) return (
    <section aria-label="Compte à deux" className="couple-card">
      <div className="flex items-center gap-4"><Rings kind="both" size={44} /><div><h2 className="text-h2 text-ink">{s.household.people.map((m) => m.name).join(" et ")}</h2>
        <p className="text-small text-muted">{s.household.from > thisMonth() ? `À deux à partir du 1er ${ymLabel(s.household.from)}` : <span className="text-warning">La fusion n&apos;a pas pu se faire</span>}</p></div></div>
      <div className="flex flex-wrap gap-3">{s.household.from <= thisMonth() && <Button variant="primary" onClick={() => restart("/parametres/foyer")}>Réessayer</Button>}{s.household.from > thisMonth() && <Link href={`/plan?periode=${s.household.from}`} onClick={() => chooseLens("both")} className={buttonClass("primary")}>Voir l&apos;aperçu</Link>}<Button disabled={busy} onClick={cancel}>Annuler la fusion</Button></div>{alert}
    </section>
  );
  const asked = s.household?.requestedBy ?? null, start0 = s.household?.from ? ymLabel(s.household.from) : null, partner = s.household?.people.find((p) => p.id !== s.me) ?? null;
  if (asked && asked !== s.me) return (
    <div className="space-y-6">
      <div className="couple-card"><div className="flex items-center gap-4"><Rings kind="both" size={36} /><p className="text-h3 text-ink">{partner?.name} vous propose un compte à deux{start0 && ` à partir de ${start0}`}</p></div><div><Button disabled={busy} onClick={cancel}>Refuser</Button></div>{alert}</div>
      <MergeWizard onDone={(scheduled) => restart(scheduled ? "/parametres/foyer" : "/patrimoine")} />
    </div>
  );
  return (
    <section aria-label="Compte à deux" className="couple-card">
      <div className="flex items-center gap-4"><Rings kind="both" size={44} /><div><h2 className="text-h2 text-ink">Compte à deux</h2>{asked && start0 && <p className="text-small text-muted">À partir de {start0}</p>}</div></div>
      {asked ? partner ? <p className="text-body text-ink">En attente de {partner.name}</p> : invite ? (
        <div><p className="text-small text-muted mb-1">Code à donner à votre partenaire, valable 48 heures</p>
          <div className="flex flex-wrap items-center gap-3"><strong className="couple-code">{invite.match(/.{1,4}/g)!.join(" ")}</strong><Button onClick={() => navigator.clipboard?.writeText(invite).then(() => toast("Code copié"), () => {})}>Copier</Button></div></div>
      ) : <p className="text-small text-muted">Code expiré</p> : null}
      {!asked && <MonthSelect id="couple-from" label="À partir de" value={from} onChange={setFrom} future />}
      {!asked && from > thisMonth() && <p className="text-small text-muted">Aperçu visible par vous deux dès l&apos;accord</p>}
      <div className="flex flex-wrap gap-3">
        {(!asked || (!partner && !invite)) && <Button variant="primary" disabled={busy} onClick={start}>{partner ? `Fusionner avec ${partner.name}` : asked ? "Nouveau code" : "Créer un compte à deux"}</Button>}
        {asked && <Button disabled={busy} onClick={cancel}>Annuler</Button>}
      </div>
      {!s.household && (
        <form className="pt-4 border-t border-line" onSubmit={(e) => { e.preventDefault(); if (code.trim()) act(sendJson("/api/household/join", "POST", { code: code.trim() })); }}>
          <label htmlFor="couple-code" className="text-small text-muted block mb-1">J&apos;ai reçu un code</label>
          <div className="flex gap-3"><input id="couple-code" className={inputClass} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} /><Button type="submit" disabled={busy || !code.trim()}>Rejoindre</Button></div>
        </form>
      )}
      {alert}
    </section>
  );
}
