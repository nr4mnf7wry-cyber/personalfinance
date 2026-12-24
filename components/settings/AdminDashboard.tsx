"use client";

import { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import LazyChart from "@/components/charts/LazyChart";
import { PageSkeleton } from "@/components/ui/States";
import { formatDate } from "@/lib/format";
import { msg } from "@/lib/i18n/settings";
import { AXIS_TICK, GOLD, GRID, SLATE, TOOLTIP_STYLE } from "@/lib/theme";

type UserRow = {
  id: string;
  name: string | null;
  email: string;
  createdAt: string;
  entryCount: number;
  transactionCount: number;
  monthsTracked: number;
  usesInvestments: boolean;
  usesDebts: boolean;
  usesAccounts: boolean;
  usesGoals: boolean;
  lastActivity: string | null;
  activeLast7Days: boolean;
  activeLast30Days: boolean;
};

type Stats = {
  totalUsers: number;
  totalEntries: number;
  totalTransactions: number;
  totalHouseholds: number;
  activeUsersLast7Days: number;
  activeUsersLast30Days: number;
  usersWithNoData: number;
  avgMonthsPerActiveUser: number;
  adoption: { investments: number; debts: number; accounts: number; goals: number };
  financialStats: {
    sampleSize: number;
    savingsRateDistribution: { label: string; count: number }[];
    netWorthDistribution: { label: string; count: number }[];
  } | null;
  signupsByMonth: { label: string; count: number }[];
  users: UserRow[];
};


export default function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/stats")
      .then(async (r) => {
        if (!r.ok) { const d = await r.json(); throw new Error(d.error ?? "Erreur"); }
        return r.json();
      })
      .then((data) => { setStats(data); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, []);

  if (loading) return <PageSkeleton />;
  if (error) return <p className="text-negative">{error}</p>;
  if (!stats) return null;

  return (
    <div className="space-y-8">
      <p className="text-xs text-gray-400">
        {msg("settings.adminDashboard.statistiques_d_usage_agregees")}
      </p>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card p-5">
          <p className="text-sm text-gray-500">{msg("settings.adminDashboard.utilisateurs_inscrits")}</p>
          <p className="text-2xl font-semibold">{stats.totalUsers}</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-gray-500">{msg("settings.adminDashboard.actifs_7_30_derniers")}</p>
          <p className="text-2xl font-semibold">{stats.activeUsersLast7Days} <span className="text-base text-gray-400">/ {stats.activeUsersLast30Days}</span></p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-gray-500">{msg("settings.adminDashboard.lignes_de_saisie_au")}</p>
          <p className="text-2xl font-semibold">{stats.totalEntries}</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-gray-500">{msg("settings.dataExport.transactions_boursieres")}</p>
          <p className="text-2xl font-semibold">{stats.totalTransactions}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <div className="card p-5">
          <p className="text-sm text-gray-500">{msg("settings.adminDashboard.inscrits_sans_aucune_saisie")}</p>
          <p className="text-2xl font-semibold">{stats.usersWithNoData}</p>
          <p className="text-xs text-gray-400 mt-1">{msg("settings.adminDashboard.signe_d_un_souci")}</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-gray-500">{msg("settings.adminDashboard.mois_suivis_en_moyenne")}</p>
          <p className="text-2xl font-semibold">{stats.avgMonthsPerActiveUser}</p>
          <p className="text-xs text-gray-400 mt-1">{msg("settings.adminDashboard.fidelite_dans_le_temps")}</p>
        </div>
        <div className="card p-5 md:col-span-1 col-span-2">
          <p className="text-sm text-gray-500 mb-1">{msg("settings.adminDashboard.adoption_par_fonctionnalite")}</p>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">{msg("settings.adminDashboard.investissements")}</span><span>{stats.adoption.investments}%</span></div>
            <div className="flex justify-between"><span className="text-gray-500">{msg("settings.debtsClient.dettes")}</span><span>{stats.adoption.debts}%</span></div>
            <div className="flex justify-between"><span className="text-gray-500">{msg("settings.adminDashboard.comptes")}</span><span>{stats.adoption.accounts}%</span></div>
            <div className="flex justify-between"><span className="text-gray-500">{msg("settings.goalsSection.objectifs")}</span><span>{stats.adoption.goals}%</span></div>
          </div>
        </div>
      </div>

      {stats.financialStats ? (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="card p-4">
            <p className="text-sm text-gray-500 mb-2">Distribution du taux d'épargne ({stats.financialStats.sampleSize} utilisateurs)</p>
            <LazyChart width="100%" height={200}>
              <BarChart data={stats.financialStats.savingsRateDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis dataKey="label" tick={AXIS_TICK} />
                <YAxis tick={AXIS_TICK} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: number) => [`${v} utilisateur${v > 1 ? "s" : ""}`, ""]} />
                <Bar isAnimationActive={false} dataKey="count" fill={GOLD} radius={[4, 4, 0, 0]} />
              </BarChart>
            </LazyChart>
          </div>
          <div className="card p-4">
            <p className="text-sm text-gray-500 mb-2">{msg("settings.adminDashboard.distribution_du_patrimoine_net")}</p>
            <LazyChart width="100%" height={200}>
              <BarChart data={stats.financialStats.netWorthDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis dataKey="label" tick={AXIS_TICK} />
                <YAxis tick={AXIS_TICK} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: number) => [`${v} utilisateur${v > 1 ? "s" : ""}`, ""]} />
                <Bar isAnimationActive={false} dataKey="count" fill={SLATE} radius={[4, 4, 0, 0]} />
              </BarChart>
            </LazyChart>
            <p className="text-xs text-gray-400 mt-1">{msg("settings.adminDashboard.cout_d_achat_pas")}</p>
          </div>
        </div>
      ) : (
        <p className="text-xs text-gray-400 -mt-4">
          {msg("settings.adminDashboard.statistiques_financieres_agregees_masquees")}
        </p>
      )}

      <div className="card p-4">
        <p className="text-sm text-gray-500 mb-2">{msg("settings.adminDashboard.inscriptions_par_mois_12")}</p>
        <LazyChart width="100%" height={220}>
          <BarChart data={stats.signupsByMonth}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
            <XAxis dataKey="label" tick={AXIS_TICK} />
            <YAxis tick={AXIS_TICK} allowDecimals={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Bar isAnimationActive={false} dataKey="count" fill={GOLD} radius={[4, 4, 0, 0]} />
          </BarChart>
        </LazyChart>
      </div>

      <div className="card overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-left text-gray-500">
              <th className="px-4 py-2">{msg("settings.adminDashboard.utilisateur")}</th>
              <th className="px-4 py-2">{msg("settings.adminDashboard.inscrit_le")}</th>
              <th className="px-4 py-2 text-right">{msg("settings.adminDashboard.lignes_saisies")}</th>
              <th className="px-4 py-2 text-right">{msg("settings.adminDashboard.mois_suivis")}</th>
              <th className="px-4 py-2">{msg("settings.adminDashboard.fonctionnalites")}</th>
              <th className="px-4 py-2">{msg("settings.adminDashboard.derniere_activite")}</th>
              <th className="px-4 py-2">{msg("settings.adminDashboard.statut")}</th>
            </tr>
          </thead>
          <tbody>
            {stats.users.map((u) => (
              <tr key={u.id} className="border-b border-gray-50">
                <td className="px-4 py-2">
                  <div className="font-medium">{u.name || "—"}</div>
                  <div className="text-xs text-gray-400">{u.email}</div>
                </td>
                <td className="px-4 py-2 text-gray-500">{formatDate(u.createdAt)}</td>
                <td className="px-4 py-2 text-right">{u.entryCount}</td>
                <td className="px-4 py-2 text-right">{u.monthsTracked}</td>
                <td className="px-4 py-2 text-xs text-gray-500">
                  {[
                    u.usesInvestments && "Invest.",
                    u.usesDebts && "Dettes",
                    u.usesAccounts && "Comptes",
                    u.usesGoals && "Objectifs",
                  ].filter(Boolean).join(", ") || "—"}
                </td>
                <td className="px-4 py-2 text-gray-500">
                  {u.lastActivity ? formatDate(u.lastActivity) : "Jamais"}
                </td>
                <td className="px-4 py-2">
                  <span className={`text-xs px-2 py-0.5 rounded ${u.activeLast30Days ? "bg-positive-soft text-positive" : "bg-gray-100 text-gray-500"}`}>
                    {u.activeLast30Days ? "Actif" : "Inactif"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
