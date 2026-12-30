"use client";
// Champ libellé des formulaires en tiroir : un libellé, un champ.
import { cloneElement, useId } from "react";
import { inputClass } from "@/components/ui/Field";

export default function FormField({ label, children, wide }: { label: string; children: React.ReactElement; wide?: boolean }) {
  const id = useId();
  return (
    <div className={wide ? "col-span-2" : "col-span-2 min-[420px]:col-span-1"}>
      <label htmlFor={id} className="text-caption text-muted block mb-1">{label}</label>
      {cloneElement(children, { id, className: `${inputClass} ${children.props.className ?? ""}` })}
    </div>
  );
}
