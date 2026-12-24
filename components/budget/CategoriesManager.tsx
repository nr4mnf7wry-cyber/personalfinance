"use client";

// Gestion centralisée des catégories (Paramètres → Catégories).
// Renommer ou changer de groupe met aussi à jour l'historique déjà saisi (géré par l'API).
import { useEffect, useState } from "react";
import CategoryCleanup from "@/components/budget/CategoryCleanup";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { fieldBase } from "@/components/ui/Field";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { errorOf, sendJson } from "@/lib/api";
import { GROUP_LABELS, Group, MONTH_LABELS } from "@/lib/budget/categories";
import { PILLARS, PILLAR_LABEL, suggestPillar } from "@/lib/calendar/month";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { msg } from "@/lib/i18n/budget";

type Cat = { id: string; name: string; group: Group; parentGroup: string | null; monthlyBudget: number | null; expiresAt: string | null; pillar?: string | null; softLimit?: number | null; softLimitOn?: boolean };
const GROUPS: Group[] = ["revenus", "fixes", "variables"];

export default function CategoriesManager() {
  const confirmDialog = useConfirm();
  const { prefs, update } = usePreferences();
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
    const res = await sendJson(`/api/categories/${c.id}`, "PATCH", data);
    if (!res.ok) setError(await errorOf(res, "La modification a échoué."));
    load();
  }
  async function add(g: Group) {
    const name = newName[g].trim();
    if (!name) return;
    const res = await sendJson("/api/categories", "POST", { group: g, name });
    if (!res.ok) { setError(await errorOf(res, "Création impossible.")); return; }
    setNewName((n) => ({ ...n, [g]: "" }));
    load();
  }
  async function remove(c: Cat) {
    const ok = await confirmDialog({ title: `Supprimer « ${c.name} » ?`, message: "La catégorie disparaît du formulaire de saisie. Les montants déjà saisis restent dans l'historique.", confirmLabel: "Supprimer", danger: true });
    if (!ok) return;
    await sendJson(`/api/categories/${c.id}`, "DELETE");
    load();
  }

  if (loading) return <PageSkeleton rows={6} />;
  const legacy = cats.filter((c) => c.group === "epargne");

  return (
    <div className="space-y-8 max-w-4xl">
      {error && <ErrorState message={error} />}
      <CategoryCleanup categories={cats as any} prefs={prefs} update={update} onDone={load} />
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
                    <input defaultValue={c.name} aria-label={msg("budget.debtsClient.nom")}
                      onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== c.name && patch(c, { name: e.target.value.trim() })}
                      className="text-sm border border-transparent hover:border-gray-300 focus:border-accent rounded-lg px-2 py-1.5 focus:outline-none" />
                    <select aria-label={`Groupe de ${c.name}`} value={c.group} onChange={(e) => patch(c, { group: e.target.value as Group })}
                      className={`${fieldBase} px-2 py-1.5`}>
                      {GROUPS.map((x) => <option key={x} value={x}>{GROUP_LABELS[x]}</option>)}
                    </select>
                    {g === "variables" ? (
                      <select aria-label={`Pilier de ${c.name}`} value={c.pillar ?? ""} onChange={(e) => patch(c, { pillar: e.target.value || null })} className={`${fieldBase} px-2 py-1.5`}>
                        <option value="">{suggestPillar(c.name) ? `Pilier ? (${PILLAR_LABEL[suggestPillar(c.name)!]} suggéré)` : "Pilier : non classé"}</option>
                        {PILLARS.map((p) => <option key={p} value={p}>{PILLAR_LABEL[p]}</option>)}
                      </select>
                    ) : (
                      <input defaultValue={c.parentGroup ?? ""} placeholder={msg("budget.categoriesManager.regroupement")} aria-label={`Regroupement de ${c.name}`}
                        onBlur={(e) => (e.target.value.trim() || null) !== c.parentGroup && patch(c, { parentGroup: e.target.value.trim() || null })}
                        className={`${fieldBase} px-2 py-1.5`} />
                    )}
                    <div className="flex items-center gap-2 justify-end">
                      {stopped && (
                        <span className="text-xs text-muted whitespace-nowrap">
                          arrêtée après {MONTH_LABELS[stopped.getMonth()].toLowerCase()} {stopped.getFullYear()}
                          <button className="ml-1 underline" onClick={() => patch(c, { expiresAt: null })}>{msg("budget.categoriesManager.reactiver")}</button>
                        </span>
                      )}
                      <Button variant="ghost" onClick={() => remove(c)} aria-label={`Supprimer ${c.name}`}>{msg("budget.debtsClient.supprimer")}</Button>
                    </div>
                  </div>
                );
              })}
              <div className="px-4 py-3 flex gap-2">
                <input value={newName[g]} onChange={(e) => setNewName((n) => ({ ...n, [g]: e.target.value }))}
                  onKeyDown={(e) => e.key === "Enter" && add(g)} placeholder={`Nouvelle catégorie…`} aria-label={`Nouvelle catégorie dans ${GROUP_LABELS[g]}`}
                  className={`${fieldBase} flex-1 min-w-0 px-3 py-1.5`} />
                <Button variant="secondary" onClick={() => add(g)} disabled={!newName[g].trim()}>{msg("budget.privateInvestments.ajouter")}</Button>
              </div>
            </div>
          </section>
        );
      })}
      {(() => { const todo = cats.filter((c) => c.group === "variables" && !c.pillar && suggestPillar(c.name)); return todo.length > 0 && (
        <p className="text-small"><Button variant="secondary" onClick={async () => { for (const c of todo) await sendJson(`/api/categories/${c.id}`, "PATCH", { pillar: suggestPillar(c.name) }); load(); }}>
          Appliquer les {todo.length} piliers suggérés</Button> <span className="text-muted">Vous pourrez les changer une par une.</span></p>); })()}
      <p className="text-small text-muted">Liens avec la fiscalité (frais de garde, dons, épargne-pension…) : <a className="underline" href="/patrimoine/fiscalite?vue=salaire">Fiscalité › Salaire</a>.</p>
      {legacy.length > 0 && (
        <section className="text-sm text-muted">
          <h2 className="font-semibold text-ink mb-1">{msg("budget.categoriesManager.anciennes_categories_epargne")}</h2>
          <p>
            {legacy.map((c) => c.name).join(", ")} — conservées dans l'historique mais plus utilisées : l'épargne est désormais calculée à partir des soldes du compte.
          </p>
        </section>
      )}
    </div>
  );
}
