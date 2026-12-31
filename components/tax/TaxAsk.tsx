"use client";
// Impôts à deux : l'accord de chacun. Rien n'est montré à l'autre sans les deux accords ; chacun retire le sien quand il veut.
import { useState } from "react";
import { Rings } from "@/components/couple/Rings";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import { errorOf, invalidateData, sendJson } from "@/lib/api";
import { setTaxSharing, useCouple } from "@/lib/couple/client";

/** Donner ou retirer son accord (`other` : prénom de l'autre personne ; `state` : où en sont les deux). */
export function useTaxConsent() {
  const { members, me, tax } = useCouple(); const confirm = useConfirm(); const toast = useToast(); const [busy, setBusy] = useState(false);
  const other = members?.find((m) => m.id !== me)?.name ?? ""; const mine = !!me && !!tax?.agreed.includes(me), theirs = !!tax?.agreed.some((id) => id !== me);
  const send = async (action: "agree" | "withdraw") => {
    setBusy(true); const r = await sendJson("/api/tax/couple", "POST", { action }).catch(() => null); setBusy(false);
    if (!r?.ok) { toast(await errorOf(r, "Accord non enregistré"), "error"); return; }
    invalidateData(); setTaxSharing((await r.json()).tax);
  };
  const agree = async () => { if (await confirm({ title: "Compter vos impôts ensemble ?", message: `${other} verra votre fiche : situation, revenus de l'année et calcul. Vous verrez la sienne. Chacun peut arrêter à tout moment.`, confirmLabel: "Donner mon accord" })) await send("agree"); };
  const withdraw = async () => { if (await confirm({ title: "Ne plus partager vos impôts ?", message: `${other} ne verra plus votre fiche, ni vous la sienne.`, confirmLabel: "Arrêter" })) await send("withdraw"); };
  return { other, busy, agree, withdraw, cancel: () => send("withdraw"), state: !members ? null : mine && theirs ? "both" as const : mine ? "waiting" as const : theirs ? "asked" as const : "none" as const };
}

/** Une ligne : proposer, attendre, accepter. Rien pour un compte seul ; `full` : aussi quand c'est déjà partagé (Paramètres). */
export default function TaxAsk({ full = false }: { full?: boolean }) {
  const { state, other, busy, agree, withdraw, cancel } = useTaxConsent(); if (!state || (state === "both" && !full)) return null;
  const text = { none: "Impôts séparés", waiting: `Impôts ensemble : en attente de ${other}`, asked: `${other} propose de compter vos impôts ensemble`, both: "Impôts ensemble" }[state];
  return (
    <div role="group" aria-label="Impôts à deux" className={`tax-ask ${state === "asked" ? "is-ask" : ""}`}>
      <Rings kind="both" size={20} /><p className="min-w-0 flex-1">{text}</p>
      {state === "waiting" ? <Button size="sm" disabled={busy} onClick={cancel}>Annuler</Button> : state === "both" ? <Button size="sm" disabled={busy} onClick={withdraw}>Arrêter</Button>
        : <Button size="sm" variant={state === "asked" ? "primary" : "secondary"} disabled={busy} onClick={agree}>{state === "asked" ? "Accepter" : "Compter ensemble"}</Button>}
    </div>
  );
}
