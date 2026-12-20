"use client";
import { useId, useState } from "react";

// Explication courte d'un indicateur — accessible au clavier, au toucher et aux lecteurs d'écran.
export default function InfoTip({ text, label = "Explication" }: { text: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="relative inline-flex align-middle">
      <button type="button" aria-label={label} aria-describedby={open ? id : undefined} aria-expanded={open}
        onClick={() => setOpen((o) => !o)} onBlur={() => setOpen(false)} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
        className="ml-1 w-4 h-4 rounded-full border border-gray-300 text-[10px] leading-none text-muted hover:text-ink inline-flex items-center justify-center">i</button>
      {open && (
        <span role="tooltip" id={id} className="absolute z-30 left-1/2 -translate-x-1/2 top-6 w-64 max-w-[80vw] rounded-lg bg-ink text-white text-xs leading-relaxed p-3 shadow-lg font-normal">
          {text}
        </span>
      )}
    </span>
  );
}
