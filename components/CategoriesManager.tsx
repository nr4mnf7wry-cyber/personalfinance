"use client";

// Gestion centralisée des catégories (Paramètres → Catégories).
// Renommer ou changer de groupe met aussi à jour l'historique déjà saisi (géré par l'API).
import { useEffect, useState } from "react";
import { useConfirm } from "@/components/ui/Dialog";
import Button from "@/components/ui/Button";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { GROUP_LABELS, Group, MONTH_LABELS } from "@/lib/categories";

type Cat = { id: string; name: string; group: Group; parentGroup: string | null; monthlyBudget: number | null; expiresAt: string | null };
const GROUPS: Group[] = ["revenus", "fixes", "variables"];

export default function CategoriesManager() {
  const confirmDialog = useConfirm();
  const [cats, setCats] = useState<Cat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState<Record<Group, string>>({ revenus: "", fixes: "", variables: "", epargne: "" });

  const load = () => {
    setError(null);
    return fetch("/api/categories").then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then(setCats).catch(() => setError("Impossible de charger les catégories.")).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  async function patch(c: Cat, data: Partial<Cat>) {
    const res = await fetch(`/api/categories/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    if (!res.ok) setError((await res.json().catch(() => null))?.error ?? "La modification a échoué.");
    load();
  }
  async function add(g: Group) {
    const name = newName[g].trim();
    if (!name) return;
    const res = await fetch("/api/categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group: g, name }) });
    if (!res.ok) { setError((await res.json().catch(() => null))?.error ?? "Création impossible."); return; }
    setNewName((n) => ({ ...n, [g]: "" }));
    load();
  }
  async function remove(c: Cat) {
    const ok = await confirmDialog({ title: `Supprimer « ${c.name} » ?`, message: "La catégorie disparaît du formulaire de saisie. Les montants déjà saisis restent dans l'historique.", confirmLabel: "Supprimer", danger: true });
    if (!ok) return;
    await fetch(`/api/categories/${c.id}`, { method: "DELETE" });
    load();
  }

  if (loading) return <PageSkeleton rows={6} />;
  const legacy = cats.filter((c) => c.group === "epargne");

  return (
    <div className="space-y-8 max-w-4xl">
      {error && <ErrorState message={error} />}
      {GROUPS.map((g) => {
        const list = cats.filter((c) => c.group === g);
        return (
          <section key={g} aria-labelledby={`cat-${g}`}>
            <h2 id={`cat-${g}`} className="text-sm font-semibold mb-2 px-1">{GROUP_LABELS[g]} <span className="text-muted font-normal">· {list.length}</span></h2>
            <div className="card divide-y divide-line">
              {list.map((c) => {
                const stopped = c.expiresAt ? new Date(c.expiresAt) : null;
                return (
                  <div key={c.id} className="px-4 py-3 grid grid-cols-1 sm:grid-cols-[1fr_150px_160px_auto] gap-2 sm:gap-3 items-center">
                    <input defaultValue={c.name} aria-label="Nom"
                      onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== c.name && patch(c, { name: e.target.value.trim() })}
                      className="text-sm border border-transparent hover:border-gray-300 focus:border-accent rounded-lg px-2 py-1.5 focus:outline-none" />
                    <select aria-label={`Groupe de ${c.name}`} value={c.group} onChange={(e) => patch(c, { group: e.target.value as Group })}
                      className="text-sm border border-gray-300 rounded-lg px-2 py-1.5 bg-surface">
                      {GROUPS.map((x) => <option key={x} value={x}>{GROUP_LABELS[x]}</option>)}
                    </select>
                    <input defaultValue={c.parentGroup ?? ""} placeholder="Regroupement" aria-label={`Regroupement de ${c.name}`}
                      onBlur={(e) => (e.target.value.trim() || null) !== c.parentGroup && patch(c, { parentGroup: e.target.value.trim() || null })}
                      className="text-sm border border-gray-300 rounded-lg px-2 py-1.5" />
                    <div className="flex items-center gap-2 justify-end">
                      {stopped && (
                        <span className="text-xs text-muted whitespace-nowrap">
                          arrêtée après {MONTH_LABELS[stopped.getMonth()].toLowerCase()} {stopped.getFullYear()}
                          <button className="ml-1 underline" onClick={() => patch(c, { expiresAt: null })}>réactiver</button>
                        </span>
                      )}
                      <Button variant="ghost" onClick={() => remove(c)} aria-label={`Supprimer ${c.name}`}>Supprimer</Button>
                    </div>
                  </div>
                );
              })}
              <div className="px-4 py-3 flex gap-2">
                <input value={newName[g]} onChange={(e) => setNewName((n) => ({ ...n, [g]: e.target.value }))}
                  onKeyDown={(e) => e.key === "Enter" && add(g)} placeholder={`Nouvelle catégorie…`} aria-label={`Nouvelle catégorie dans ${GROUP_LABELS[g]}`}
                  className="flex-1 min-w-0 text-sm border border-gray-300 rounded-lg px-3 py-1.5" />
                <Button variant="secondary" onClick={() => add(g)} disabled={!newName[g].trim()}>Ajouter</Button>
              </div>
            </div>
          </section>
        );
      })}
      {legacy.length > 0 && (
        <section className="text-sm text-muted">
          <h2 className="font-semibold text-ink mb-1">Anciennes catégories « épargne »</h2>
          <p>
            {legacy.map((c) => c.name).join(", ")} — conservées dans l'historique mais plus utilisées : l'épargne est désormais calculée à partir des soldes du compte.
          </p>
        </section>
      )}
    </div>
  );
}
