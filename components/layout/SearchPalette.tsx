"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBlur } from "@/components/layout/BlurToggle";
import { getJson } from "@/lib/api";
import { displayCategory } from "@/lib/budget/categoryNames";
import { activeView, spaceId } from "@/lib/couple/client";
import { formatDate } from "@/lib/format";
import { CONCEPTS } from "@/lib/help/concepts";
import { msg } from "@/lib/i18n/layout";
import { SECTIONS, SAISIE, SETTINGS } from "@/lib/navigation";
import { indexOf, search, type Indexed } from "@/lib/search/fuzzy";

// Recherche globale (Ctrl/Cmd + K, icône loupe sur mobile) : pages, actions, catégories, comptes,
// placements, transactions, objectifs, fiscalité et aide. Index local, rien n'est envoyé à l'extérieur.
type Group = "Actions" | "Pages" | "Catégories" | "Comptes" | "Placements" | "Transactions" | "Objectifs" | "Fiscalité" | "Aide";
type Item = { id: string; label: string; group: Group; hint?: string; keywords?: string; action: string; run: () => void };
const GROUP_ORDER: Group[] = ["Actions", "Pages", "Fiscalité", "Aide", "Catégories", "Comptes", "Placements", "Objectifs", "Transactions"];
const RECENT_KEY = "recherches-recentes";
const TAX_VIEWS: [string, string, string][] = [
  ["synthese", "Synthèse fiscale", "impot belasting tax estimation remboursement supplement"], ["revenus", "Revenus imposables", "salaire loon 281.10 brut"],
  ["deductions", "Déductions et réductions", "aftrek vermindering deductions pension dons giften garde"], ["placements", "Fiscalité des placements", "dividendes interets tob plus-values"],
  ["autres", "Autres taxes", "precompte immobilier onroerende voorheffing circulation verkeersbelasting"], ["opportunites", "Opportunités fiscales", "optimisation besparen saving"],
  ["scenarios", "Scénarios fiscaux", "et si what if simulation"], ["profil", "Profil fiscal", "situation etat civil enfants profile"],
];

type SearchData = { categories: any[]; accounts: any[]; instruments: any[]; transactions: any[]; goals: any[] };
// Gardé par vue (compte à deux : les deux ensemble, ou un prénom)
let dataCache: { key: string; data: SearchData } | null = null;
const cacheKey = () => `${spaceId() ?? ""}|${activeView() ?? ""}`;
const cached = () => (dataCache?.key === cacheKey() ? dataCache.data : null);
async function loadData(): Promise<SearchData> {
  const key = cacheKey(), hit = cached(); if (hit) return hit;
  const [categories, accounts, instruments, inv, goals] = await Promise.all([
    getJson("/api/categories", []), getJson("/api/accounts", []), getJson("/api/instruments", []), getJson("/api/investments", { transactions: [] }), getJson("/api/goals", []),
  ]);
  const data = { categories, accounts, instruments, transactions: Array.isArray(inv) ? inv : inv.transactions ?? [], goals };
  dataCache = { key, data }; return data;
}
const readRecent = (): string[] => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); } catch { return []; } };

export default function Palette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { blurred, toggle } = useBlur();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [data, setData] = useState<SearchData | null>(cached);
  const [recent, setRecent] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const restore = useRef<Element | null>(null);
  useEffect(() => { loadData().then(setData).catch(() => {}); setRecent(readRecent()); }, []);

  const go = useCallback((href: string) => { onClose(); router.push(href); }, [onClose, router]);
  const index = useMemo(() => {
    const it: Indexed<Item>[] = [];
    const add = (i: Omit<Item, "run"> & { href?: string; run?: () => void }, fields: (string | undefined)[], boost = 0) =>
      it.push(indexOf({ ...i, run: i.run ?? (() => go(i.href!)) }, [i.label, ...fields], boost));
    add({ id: "a-saisie", group: "Actions", label: msg("layout.commandPalette.ajouter_une_saisie"), action: "Ajouter", href: "/input" }, ["saisir mois depense revenu solde invoer add entry"], 1);
    add({ id: "a-blur", group: "Actions", label: blurred ? "Afficher les montants" : "Masquer les montants", action: "Exécuter", run: () => { toggle(); onClose(); } }, ["confidentialite flou prive privacy verbergen"], 1);
    add({ id: "a-actif", group: "Actions", label: "Ajouter un actif ou un prêt", action: "Ouvrir", href: "/patrimoine" }, ["maison voiture immobilier pret huis lening asset"]);
    for (const [h, l, k] of [["/patrimoine/comptes", "Comptes", "banque solde rekening"], ["/patrimoine/epargne-pension", "Épargne-pension", "pensioensparen"], ["/patrimoine/actions-employeur", "Actions de l'employeur", "rsu espp matching"]]) add({ id: h, group: "Pages", label: `Patrimoine › ${l}`, action: "Ouvrir", href: h }, [k]);
    add({ id: "a-export", group: "Actions", label: msg("layout.commandPalette.exporter_mes_donnees"), action: "Ouvrir", href: "/parametres/export" }, ["csv excel sauvegarde export"]);
    for (const s of [...SECTIONS, SAISIE, SETTINGS]) for (const t of s.tabs ?? [{ href: s.href, label: s.label }])
      add({ id: t.href, group: "Pages", label: t.label === s.label ? s.label : `${s.label} › ${t.label}`, action: "Ouvrir", href: t.href }, [t.href === "/parametres/foyer" ? "menage foyer couple fusion partenaire conjoint gezin" : undefined], 1);
    if (spaceId()) add({ id: "p-historique", group: "Pages", label: "Historique du compte à deux", action: "Ouvrir", href: "/parametres/historique" }, ["modifications qui a change geschiedenis"]);
    add({ id: "p-aide", group: "Pages", label: msg("layout.commandPalette.aide_definitions"), action: "Ouvrir", href: "/aide" }, ["help hulp lexique glossaire"]);
    for (const [v, l, k] of TAX_VIEWS) add({ id: `t-${v}`, group: "Fiscalité", label: l, action: "Ouvrir", href: `/patrimoine/fiscalite${v === "synthese" ? "" : `?vue=${v}`}` }, [k, "fiscalite impot"]);
    for (const c of CONCEPTS) add({ id: `h-${c.id}`, group: c.topic === "fiscalite" ? "Fiscalité" : "Aide", label: c.title, hint: "Définition", action: "Voir l'explication", href: `/aide#${c.id}` }, [c.short, ...(c.synonyms ?? [])]);
    if (data) {
      for (const c of data.categories) add({ id: `c-${c.id}`, group: "Catégories", label: displayCategory(c.name), hint: c.group, action: "Analyser", href: `/plan/analyse` }, [c.name, c.group]);
      for (const a of data.accounts) add({ id: `ac-${a.id}`, group: "Comptes", label: a.name, action: "Ouvrir", href: "/patrimoine/comptes" }, [a.bank ?? a.institution]);
      for (const i of data.instruments) add({ id: `i-${i.id}`, group: "Placements", label: i.name, hint: i.ticker ?? i.isin ?? undefined, action: "Voir la position", href: "/patrimoine/investissements?vue=positions" }, [i.ticker, i.isin, i.type]);
      for (const g of data.goals) add({ id: `g-${g.id}`, group: "Objectifs", label: g.name, action: "Ouvrir", href: `/plan/annuel?objectif=${g.id}` }, ["objectif doel goal"]);
      for (const t of data.transactions.slice(0, 300)) add({ id: `tx-${t.id}`, group: "Transactions", label: `${t.type === "vente" ? "Vente" : "Achat"} ${t.label ?? t.ticker ?? ""}`, hint: formatDate(t.date), action: "Ouvrir", href: "/patrimoine/investissements?vue=operations" }, [t.ticker, formatDate(t.date)], -1);
    }
    return it;
  }, [data, blurred, toggle, go, onClose]);

  const results = useMemo(() => {
    if (!q.trim()) {
      const byId = new Map(index.map((i) => [i.item.id, i.item]));
      const rec = recent.map((id) => byId.get(id)).filter((x): x is Item => !!x).map((x) => ({ ...x, group: x.group }));
      const sugg = index.filter((i) => i.item.group === "Actions").map((i) => i.item);
      return [...rec.map((r) => ({ ...r, hint: "Récent" })), ...sugg.filter((s) => !recent.includes(s.id))];
    }
    const found = search(index, q, 60);
    return GROUP_ORDER.flatMap((g) => found.filter((f) => f.group === g).slice(0, g === "Transactions" ? 5 : 8));
  }, [q, index, recent]);

  const run = (r: Item) => {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify([r.id, ...readRecent().filter((x) => x !== r.id)].slice(0, 6))); } catch { /* stockage indisponible */ }
    r.run();
  };
  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => {
    restore.current = document.activeElement;
    input.current?.focus();
    return () => { (restore.current as HTMLElement | null)?.focus?.(); };
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (results[active]) run(results[active]); }
    else if (e.key === "Tab") { e.preventDefault(); }
  };
  useEffect(() => { document.getElementById(`cmd-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[10vh]" onKeyDown={onKey}>
      <div className="dimmer absolute inset-0 bg-ink/30" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label={msg("layout.commandPalette.recherche")} className="pop-in relative w-full max-w-lg bg-surface rounded-xl border border-line shadow-elev-2 overflow-hidden">
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={msg("layout.commandPalette.rechercher_une_page_une")}
          role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-autocomplete="list" aria-activedescendant={results[active] ? `cmd-${active}` : undefined}
          className="w-full px-4 py-3.5 text-body border-b border-line outline-none bg-transparent" />
        <ul id="cmd-list" role="listbox" aria-label={msg("layout.commandPalette.resultats")} className="max-h-[55vh] overflow-y-auto py-1">
          {results.length === 0 && <li className="px-4 py-6 text-small text-muted text-center">{msg("layout.commandPalette.aucun_resultat")}</li>}
          {results.map((r, i) => (
            <li key={r.id} role="presentation">
              {(i === 0 || results[i - 1].group !== r.group) && q.trim() && <p className="px-4 pt-2 pb-1 text-caption text-muted" aria-hidden="true">{r.group}</p>}
              <div id={`cmd-${i}`} role="option" aria-selected={i === active} onMouseMove={() => setActive(i)} onClick={() => run(r)}
                className={clsx("px-4 py-2 text-body cursor-pointer flex items-center justify-between gap-3", i === active ? "bg-cream text-ink" : "text-gray-700")}>
                <span className="truncate">{r.label}{r.hint && <span className="text-caption text-muted ml-2">{r.hint}</span>}</span>
                <span className="text-caption text-muted shrink-0">{i === active ? `${r.action} ↵` : r.group}</span>
              </div>
            </li>
          ))}
        </ul>
        <p className="px-4 py-2 border-t border-line text-caption text-muted">{msg("layout.commandPalette.choisir_entree_ouvrir_echap")}</p>
      </div>
    </div>
  );
}
