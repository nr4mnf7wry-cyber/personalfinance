"use client";
import { useEffect, useState } from "react";
import { useConfirm } from "@/components/ui/Dialog";
import { fieldBase } from "@/components/ui/Field";
import { PageSkeleton } from "@/components/ui/States";
import { getJson, sendJson } from "@/lib/api";
import { msg } from "@/lib/i18n/settings";

type Member = { id: string; name: string | null; email: string };
type Invite = { id: string; code: string; createdAt: string };
type Household = { id: string; name: string | null; members: Member[]; invites: Invite[] } | null;
type SharingRow = { module: string; visible: boolean };

const MODULE_LABELS: Record<string, string> = {
  entries: "Saisie (revenus et dépenses)",
  investments: "Investissements cotés (actions, ETF)",
  private_investments: "Investissements non cotés",
  debts: "Dettes",
  accounts: "Comptes bancaires",
  goals: "Objectifs patrimoniaux",
  plan: "Plan : salaire net planifié uniquement",
};

export default function HouseholdSettings() {
  const confirmDialog = useConfirm();
  const [household, setHousehold] = useState<Household>(null);
  const [sharing, setSharing] = useState<SharingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [newInviteCode, setNewInviteCode] = useState<string | null>(null);

  function refetch() {
    return Promise.all([
      getJson("/api/household").then((d) => setHousehold(d.household)),
      getJson("/api/household/sharing").then(setSharing),
    ]).then(() => setLoading(false));
  }
  useEffect(() => { refetch(); }, []);

  async function handleCreate() {
    setError(null);
    const res = await sendJson("/api/household", "POST");
    if (!res.ok) { const d = await res.json(); setError(d.error); return; }
    refetch();
  }

  async function handleJoin() {
    setError(null);
    if (!joinCode) return;
    const res = await fetch("/api/household/join", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: joinCode.trim() }),
    });
    if (!res.ok) { const d = await res.json(); setError(d.error); return; }
    setJoinCode("");
    refetch();
  }

  async function handleLeave() {
    if (!(await confirmDialog({ title: msg("settings.householdSettings.quitter_ce_foyer_2"), message: "Vos données personnelles ne sont pas supprimées : elles redeviennent simplement privées.", confirmLabel: "Quitter le foyer", danger: true }))) return;
    await sendJson("/api/household/leave", "POST");
    refetch();
  }

  async function handleInvite() {
    const res = await sendJson("/api/household/invite", "POST");
    if (res.ok) {
      const invite = await res.json();
      setNewInviteCode(invite.code);
      refetch();
    }
  }

  async function handleToggleSharing(mod: string, visible: boolean) {
    setSharing((s) => s.map((r) => (r.module === mod ? { ...r, visible } : r)));
    await sendJson("/api/household/sharing", "PATCH", { module: mod, visible });
  }

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-8 max-w-2xl">
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">{msg("settings.estateClient.foyer")}</h2>
        <p className="text-sm text-gray-500">
          {msg("settings.householdSettings.un_foyer_permet_de")}
        </p>

        {error && <p className="text-sm text-negative">{error}</p>}

        {!household ? (
          <div className="card p-5 space-y-4">
            <div>
              <button onClick={handleCreate} className="bg-ink text-surface hover:bg-gray-800 rounded-lg px-4 py-2 text-sm font-medium">
                {msg("settings.householdSettings.creer_un_foyer")}
              </button>
            </div>
            <div className="border-t border-gray-100 pt-4">
              <label htmlFor="household-join-code" className="text-xs text-gray-500 block mb-1">{msg("settings.householdSettings.ou_rejoindre_un_foyer")}</label>
              <div className="flex gap-2">
                <input
                  id="household-join-code"
                  autoComplete="off"
                  spellCheck={false}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder={msg("settings.householdSettings.ex_a1b2c3d4")}
                  className={`${fieldBase} px-3 py-2 flex-1 min-w-0`}
                />
                <button onClick={handleJoin} className="border border-accent text-accent-strong rounded-lg px-4 py-2 text-sm font-medium">
                  {msg("settings.householdSettings.rejoindre")}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="card p-5 space-y-4">
            <div>
              <p className="text-sm text-gray-500 mb-2">{msg("settings.householdSettings.membres_du_foyer")}</p>
              <ul className="space-y-1">
                {household.members.map((m) => (
                  <li key={m.id} className="text-sm text-ink">{m.name || m.email}</li>
                ))}
              </ul>
            </div>

            <div className="border-t border-gray-100 pt-4">
              <button onClick={handleInvite} className="text-sm text-accent-strong font-medium">
                {msg("settings.householdSettings.generer_un_code_d")}
              </button>
              {newInviteCode && (
                <p className="text-sm mt-2 bg-cream rounded-lg p-3">
                  Code : <span className="font-mono font-semibold">{newInviteCode}</span> — partage-le à la personne que tu veux inviter
                  (elle doit avoir un compte, puis le saisir dans "Rejoindre un foyer existant"). Valable 48 h, une seule fois.
                </p>
              )}
              {household.invites.length > 0 && (
                <div className="mt-2 space-y-1">
                  {household.invites.map((inv) => (
                    <p key={inv.id} className="text-xs text-gray-400">
                      Code en attente : <span className="font-mono">{inv.code}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-gray-100 pt-4">
              <button onClick={handleLeave} className="text-sm text-negative">
                {msg("settings.householdSettings.quitter_ce_foyer")}
              </button>
            </div>
          </div>
        )}
      </section>

      {household && (
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">{msg("settings.householdSettings.ce_que_je_partage")}</h2>
            <p className="text-sm text-gray-500">
              {msg("settings.householdSettings.decide_toi_meme_module")}
            </p>
          </div>
          <div className="card divide-y divide-gray-50">
            {sharing.map((row) => (
              <label key={row.module} className="flex items-center justify-between px-5 py-3 cursor-pointer">
                <span className="text-sm text-ink">{MODULE_LABELS[row.module] ?? row.module}</span>
                <input
                  type="checkbox"
                  checked={row.visible}
                  onChange={(e) => handleToggleSharing(row.module, e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </label>
            ))}
          </div>
          <p className="text-xs text-gray-400">
            {msg("settings.householdSettings.ces_reglages_sont_enregistres")}
          </p>
        </section>
      )}
    </div>
  );
}
