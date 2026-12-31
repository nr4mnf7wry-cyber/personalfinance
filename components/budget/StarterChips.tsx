"use client";
// Compte neuf : noms courants proposés tant qu'un groupe a peu de catégories. Un clic crée la catégorie, rien n'est créé d'office.
import { starterNames } from "@/lib/budget/starter";

export default function StarterChips({ group, existing, onPick, who, className = "" }: { group: string; existing: string[]; onPick: (name: string) => void; /** prénom, pour un revenu du compte à deux */ who?: string; className?: string }) {
  const names = starterNames(group, existing); if (!names.length) return null;
  return <div className={`starter-chips ${className}`}>{names.map((n) => <button key={n} type="button" data-edit aria-label={`Créer ${n}${who ? `, ${who}` : ""}`} onClick={() => onPick(n)}>+ {n}</button>)}</div>;
}
