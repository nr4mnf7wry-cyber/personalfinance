"use client";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import type { Concept } from "@/lib/help/concepts";
import { msg } from "@/lib/i18n/ui";

// ⓘ : définition courte à la demande (survol, clic, clavier, lecteur d'écran).
// `concept` reprend la définition de la base de connaissance (écrite une seule fois) avec « En savoir plus ».
export default function InfoTip({ text, concept, label = "Explication" }: { text?: string; concept?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  // La base de connaissance n'est chargée qu'au premier survol/clic (pas dans le paquet de la page).
  const [c, setC] = useState<Concept | undefined>();
  useEffect(() => { if (open && concept && !c) import("@/lib/help/concepts").then((m) => setC(m.conceptById(concept))); }, [open, concept, c]);
  const body = concept ? c?.short ?? "…" : text;
  if (!concept && !text) return null;
  return (
    <span className="relative inline-flex align-middle" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" aria-label={label} aria-describedby={open ? id : undefined} aria-expanded={open}
        onClick={() => setOpen((o) => !o)} onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) setOpen(false); }}
        className="ml-1 w-4 h-4 rounded-full border border-gray-300 text-[10px] leading-none text-muted hover:text-ink inline-flex items-center justify-center">i</button>
      {open && (
        <span role="tooltip" id={id} className="popover absolute z-30 left-1/2 -translate-x-1/2 top-6 w-64 max-w-[80vw] rounded-lg bg-ink text-surface text-xs leading-relaxed p-3 shadow-elev-2 font-normal">
          {body}
          {c && <Link href={`/aide#${c.id}`} className="block mt-1.5 underline underline-offset-2 text-white/80 hover:text-white">{msg("ui.infoTip.en_savoir_plus")}</Link>}
        </span>
      )}
    </span>
  );
}
