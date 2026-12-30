"use client";
// Paramètres › Compte à deux : proposer, rejoindre, confirmer la fusion ; puis historique et séparation.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import MergeWizard from "@/components/couple/MergeWizard";
import { Rings } from "@/components/couple/Rings";
import Button, { buttonClass } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { errorOf, getJson, sendJson } from "@/lib/api";
import type { Member } from "@/lib/couple/names";
import { formatDate } from "@/lib/format";

export type CoupleState = { me: string; name: string; members: Member[] | null; spaceId: string | null; since: string | null; household: { people: Member[]; requestedBy: string | null } | null };
/** Nouveau compte affiché : la page est rechargée en entier, aucune donnée de l'ancien compte ne reste à l'écran. */
const restart = (href: string) => { window.location.assign(href); };

export default function CoupleSettings({ onChange }: { onChange?: (s: CoupleState) => void }) {
  const [s, setS] = useState<CoupleState | null>(null); const [invite, setInvite] = useState<string | null>(null); const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const confirm = useConfirm(); const toast = useToast();
  const load = useCallback(async () => {
    try {
      const [c, h] = await Promise.all([getJson<CoupleState>("/api/couple"), getJson<{ household: { invites: { code: string }[] } | null }>("/api/household")]);
      setS(c); setInvite(h.household?.invites[0]?.code ?? null); setErr(null); onChange?.(c);
    } catch (e) { setErr((e as Error).message); }
  }, [onChange]);
  useEffect(() => { load(); }, [load]);
  const act = async (r: Promise<Response>, ok?: () => void) => { setBusy(true); setErr(null); const x = await r.catch(() => null); setBusy(false); if (!x?.ok) return setErr(await errorOf(x)); if (ok) ok(); else load(); };
  if (!s) return err ? <ErrorState message={err} onRetry={load} /> : <PageSkeleton rows={3} />;
  const start = () => act(sendJson("/api/couple", "POST", { action: "start" })); const cancel = () => act(sendJson("/api/couple", "POST", { action: "cancel" }));
  const alert = err && <p role="alert" className="text-small text-negative">{err}</p>;

  if (s.members) return (
    <section aria-label="Compte à deux" className="couple-card">
      <div className="flex items-center gap-4"><Rings kind="both" size={44} /><div><h2 className="text-h2 text-ink">{s.members.map((m) => m.name).join(" et ")}</h2>{s.since && <p className="text-small text-muted">Depuis le {formatDate(s.since)}</p>}</div></div>
      <div className="flex flex-wrap gap-3">
        <Link href="/parametres/historique" className={buttonClass("primary")}>Historique</Link>
        <Button disabled={busy} onClick={async () => {
          if (!(await confirm({ title: "Séparer le compte à deux ?", message: "Chacun retrouve un compte personnel : ce qui est à lui en entier, et la moitié du commun.", confirmLabel: "Séparer", danger: true }))) return;
          act(sendJson("/api/couple/separate", "POST"), () => restart("/parametres/foyer"));
        }}>Séparer</Button>
      </div>{alert}
    </section>
  );
  const asked = s.household?.requestedBy ?? null, partner = s.household?.people.find((p) => p.id !== s.me) ?? null;
  if (asked && asked !== s.me) return (
    <div className="space-y-6">
      <div className="couple-card"><div className="flex items-center gap-4"><Rings kind="both" size={36} /><p className="text-h3 text-ink">{partner?.name} vous propose un compte à deux</p></div><div><Button disabled={busy} onClick={cancel}>Refuser</Button></div>{alert}</div>
      <MergeWizard onDone={() => restart("/patrimoine")} />
    </div>
  );
  return (
    <section aria-label="Compte à deux" className="couple-card">
      <div className="flex items-center gap-4"><Rings kind="both" size={44} /><h2 className="text-h2 text-ink">Compte à deux</h2></div>
      {asked ? partner ? <p className="text-body text-ink">En attente de {partner.name}</p> : invite ? (
        <div><p className="text-small text-muted mb-1">Code à donner à votre partenaire, valable 48 heures</p>
          <div className="flex flex-wrap items-center gap-3"><strong className="couple-code">{invite.match(/.{1,4}/g)!.join(" ")}</strong><Button onClick={() => navigator.clipboard?.writeText(invite).then(() => toast("Code copié"), () => {})}>Copier</Button></div></div>
      ) : <p className="text-small text-muted">Code expiré</p> : null}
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
