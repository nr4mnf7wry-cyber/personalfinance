"use client";
// « À qui ? » : un membre, l'autre, ou les deux. Obligatoire pour un bien, un prêt, un compte ou un placement d'un compte à deux.
import { Rings } from "@/components/couple/Rings";
import { useCouple } from "@/lib/couple/client";
import type { Member, Owner } from "@/lib/couple/names";

/** `value` undefined = pas encore choisi. Rien ne s'affiche pour un compte seul. */
export default function OwnerPicker({ value, onChange, label = "À qui", compact = false, people }: { value: Owner | undefined; onChange: (v: Owner) => void; label?: string; compact?: boolean; /** avant la fusion : les deux personnes */ people?: Member[] }) {
  const couple = useCouple().members; const members = people ?? couple;
  if (!members) return null;
  const options: { id: Owner; name: string }[] = [{ id: members[0].id, name: members[0].name }, { id: null, name: "À deux" }, { id: members[1].id, name: members[1].name }];
  return (
    <div className={compact ? "" : "col-span-2"}>
      {!compact && <p className="text-caption text-muted mb-1">{label}</p>}
      <div role="radiogroup" aria-label={label} className="owner-picker">
        {options.map((o) => (
          <button key={o.id ?? "both"} type="button" role="radio" aria-checked={value !== undefined && value === o.id} onClick={() => onChange(o.id)}>
            <Rings kind={o.id == null ? "both" : o.id === members[0].id ? "a" : "b"} size={16} /><span className="truncate">{o.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
/** Champ à envoyer avec un formulaire : rien pour un compte seul, null si les deux. */
export function useOwnerField(initial: Owner | undefined) {
  const { members } = useCouple();
  return { needed: !!members, initial: members ? initial : undefined, body: (v: Owner | undefined) => (members && v !== undefined ? { ownerId: v } : {}) };
}
