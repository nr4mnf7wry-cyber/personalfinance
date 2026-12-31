"use client";
// Feuille de saisie rapide : montant (calcul permis « 12,5+8 »), catégorie (les plus utilisées en premier), pilier,
// note, projet, compte. « Ajouter » ou « Ajouter et suivant » pour les séries. Une catégorie peut être créée sur place :
// noms proposés tant que le groupe en a peu, ou nom libre ; à deux, chaque prénom a sa propre ligne d'ajout de revenu.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RevenueHead, useRevenueOwners } from "@/components/couple/revenue";
import Button from "@/components/ui/Button";
import { fieldBase } from "@/components/ui/Field";
import { starterNames } from "@/lib/budget/starter";
import { PILLAR_LABEL, parseAmountExpr, type DayEntry } from "@/lib/calendar/month";
import type { Owner } from "@/lib/couple/names";
import { formatEur } from "@/lib/format";

export type Cat = { id: string; name: string; group: string; ownerId?: string | null; pillar?: string | null; archived?: boolean };
export type SheetGoal = { id: string; name: string; lines: { id: string; name: string }[] };
const field = `${fieldBase} w-full px-3 py-2`;

export type EntryGroup = "variables" | "revenus" | "fixes";
const chip = "rounded-full px-3 py-1 text-small border", dashed = `${chip} border-dashed border-gray-300 text-muted hover:text-ink hover:border-gray-500`;

/** « + Nouvelle » : devient un champ ; Entrée crée la catégorie. */
function NewName({ label, onAdd }: { label: string; onAdd: (name: string) => void }) {
  const [v, setV] = useState<string | null>(null); const add = () => { if (v?.trim()) onAdd(v.trim()); setV(null); };
  if (v == null) return <button type="button" aria-label={label} className={dashed} onClick={() => setV("")}>+ Nouvelle</button>;
  return <input autoFocus value={v} maxLength={120} aria-label={label} placeholder="Nom" className={`${fieldBase} w-36 rounded-full px-3 py-1 text-small`} onChange={(e) => setV(e.target.value)} onBlur={add}
    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setV(null); } }} />;
}

export default function EntrySheet({ open, date, initial, start, owner, today, cats, usage, projects, accounts, onClose, onSubmit, onCreate, children }: {
  open: boolean; date: string; initial?: DayEntry | null; /** type ouvert d'office (« + Revenu », « + Charge fixe ») */ start?: EntryGroup; /** revenu d'un prénom : seul le sien est proposé */ owner?: Owner; /** AAAA-MM-JJ */ today?: string; cats: Cat[]; usage: Record<string, number>; projects: SheetGoal[]; accounts: { id: string; name: string }[];
  /** crée une catégorie ; renvoie la catégorie ou un message d'erreur */ onCreate?: (group: string, name: string, owner?: Owner) => Promise<Cat | string>;
  onClose: () => void; onSubmit: (e: Omit<DayEntry, "id"> & { projectLineId?: string | null }, next: boolean) => Promise<string | null>;
  children?: (category: Cat | null, amount: number | null) => React.ReactNode;
}) {
  const [group, setGroup] = useState<EntryGroup>("variables");
  const [expr, setExpr] = useState(""); const [cat, setCat] = useState<string>(""); const [q, setQ] = useState("");
  const [note, setNote] = useState(""); const [project, setProject] = useState(""); const [account, setAccount] = useState(""); const [day, setDay] = useState(date);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [more, setMore] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setDay(initial?.date ?? date); setGroup((initial?.group as any) ?? start ?? "variables"); setExpr(initial ? String(initial.amount).replace(".", ",") : ""); setCat(initial?.category ?? "");
    setNote(initial?.note ?? ""); setProject(initial?.projectId ? `${initial.projectId}|${(initial as any).projectLineId ?? ""}` : ""); setAccount(initial?.accountId ?? ""); setErr(null); setQ("");
    setTimeout(() => amountRef.current?.focus(), 30);
  }, [open, initial, date, start]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open, onClose]);
  const amount = parseAmountExpr(expr);
  const owners = useRevenueOwners(cats); const byPerson = group === "revenus" ? owners : null; // compte à deux : revenus par prénom
  const list = useMemo(() => cats.filter((c) => c.group === group && !c.archived).sort((a, b) => (usage[b.name] ?? 0) - (usage[a.name] ?? 0) || a.name.localeCompare(b.name)), [cats, group, usage]);
  const chips = list.slice(0, 8); const found = q ? list.filter((c) => c.name.toLowerCase().includes(q.toLowerCase())) : [];
  const selected = cats.find((c) => c.name === cat && c.group === group) ?? null;
  if (!open) return null;
  const names = list.map((c) => c.name); const later = !initial && !!today && day > today; // jour à venir : prévu, pas encore fait
  async function create(name: string, owner?: Owner) {
    if (!onCreate) return; const have = byPerson ? [] : list; const same = have.find((c) => c.name.toLowerCase() === name.toLowerCase()); if (same) { setCat(same.name); return; }
    const c = await onCreate(group, name, owner); if (typeof c === "string") setErr(c); else { setCat(c.name); setErr(null); }
  }
  const adders = (have: string[], owner?: Owner, who?: string) => onCreate && !initial && <>
    {starterNames(group, have).map((n) => <button key={n} type="button" className={dashed} aria-label={`Créer ${n}${who ? `, ${who}` : ""}`} onClick={() => create(n, owner)}>+ {n}</button>)}
    <NewName label={`Nouvelle catégorie${who ? `, ${who}` : ""}`} onAdd={(n) => create(n, owner)} /></>;
  async function submit(next: boolean) {
    if (amount == null || amount <= 0) { setErr("Montant invalide"); amountRef.current?.focus(); return; }
    if (!selected) { setErr("Choisissez une catégorie"); return; }
    setBusy(true); setErr(null);
    const [pid, lid] = project.split("|");
    const e = await onSubmit({ date: day, group, category: selected.name, amount, note: note || null, projectId: pid || null, projectLineId: lid || null, accountId: account || null }, next);
    setBusy(false);
    if (e) { setErr(e); return; }
    if (next) { setExpr(""); setNote(""); amountRef.current?.focus(); }
  }
  // Rendue dans <body> : au-dessus de la barre de navigation mobile, hors du contexte d'empilement du calendrier
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={initial ? "Modifier une ligne" : "Ajouter une ligne"}>
      <button type="button" aria-label="Fermer" onClick={onClose} className="absolute inset-0 bg-ink/30 sheet-backdrop" />
      <form onSubmit={(ev) => { ev.preventDefault(); submit(false); }} className="sheet relative w-full sm:max-w-md bg-surface rounded-t-2xl sm:rounded-2xl shadow-[var(--elev-2)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3">
          <div className="flex rounded-lg border border-line p-0.5 text-small" role="radiogroup" aria-label="Type">
            {(["variables", "fixes", "revenus"] as const).map((g) => (
              <button key={g} type="button" role="radio" aria-checked={group === g} onClick={() => { setGroup(g); setCat(""); }} className={`px-3 py-1 rounded-md ${group === g ? "bg-ink text-surface" : "text-muted"}`}>
                {g === "variables" ? "Dépense" : g === "fixes" ? "Charge fixe" : "Revenu"}</button>))}
          </div>
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Date" className={`${fieldBase} px-2 py-1 text-small`} />
        </div>
        <label className="block">
          <span className="sr-only">Montant</span>
          <input ref={amountRef} inputMode="decimal" autoComplete="off" value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="0,00"
            className="w-full bg-transparent text-4xl font-semibold tabular-nums text-ink outline-none border-b border-line focus:border-accent py-1" />
          {expr && /[+\-]/.test(expr.slice(1)) && <span className="text-caption text-muted">= {amount == null ? "?" : <span className="money">{formatEur(amount)}</span>}</span>}
        </label>
        <div>
          {byPerson?.group(list, (c) => c.name).filter((g) => !owner || g.owner === owner).map((g) => (
            <div key={g.owner ?? "both"} className="mb-3">
              <RevenueHead owner={g.owner} name={g.name} />
              <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Revenus, ${g.name}`}>
                {g.items.map((c) => <button key={c.id} type="button" role="radio" aria-checked={cat === c.name} onClick={() => setCat(c.name)}
                  className={`${chip} ${cat === c.name ? "bg-ink text-surface border-ink" : "border-line text-ink hover:bg-gray-50"}`}>{byPerson.short(c.name)}</button>)}
                {g.owner && adders(g.items.map((c) => byPerson.short(c.name)), g.owner, g.name)}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Catégorie" hidden={!!byPerson}>
            {!byPerson && chips.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={cat === c.name} onClick={() => setCat(c.name)}
                className={`${chip} ${cat === c.name ? "bg-ink text-surface border-ink" : "border-line text-ink hover:bg-gray-50"}`}>{c.name}</button>))}
            {!byPerson && adders(names)}
          </div>
          {!byPerson && list.length > chips.length && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une catégorie" aria-label="Rechercher une catégorie" className={`${field} mt-2 text-small`} />}
          {found.length > 0 && <div className="mt-1 flex flex-wrap gap-1.5">{found.slice(0, 10).map((c) => <button key={c.id} type="button" onClick={() => { setCat(c.name); setQ(""); }} className="rounded-full px-3 py-1 text-small border border-line">{c.name}</button>)}</div>}
          {selected && group === "variables" && <p className="text-caption text-muted mt-1.5">Pilier : {PILLAR_LABEL[((selected.pillar ?? "none") as keyof typeof PILLAR_LABEL)] ?? "Non classé"}</p>}
        </div>
        {children?.(selected, amount)}
        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="text-small text-muted underline-offset-2 hover:underline">{more ? "Moins d'options" : "Note, projet, compte"}</button>
        {more && (
          <div className="grid gap-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Note" aria-label="Note" className={field} />
            {projects.length > 0 && <select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Projet" className={field}>
              <option value="">Aucun projet</option>{projects.map((p) => [<option key={p.id} value={`${p.id}|`}>{p.name}</option>, ...p.lines.map((l) => <option key={l.id} value={`${p.id}|${l.id}`}>{p.name} › {l.name}</option>)])}</select>}
            {accounts.length > 0 && <select value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Compte" className={field}><option value="">Compte : —</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
          </div>
        )}
        {err && <p role="alert" className="text-small text-negative">{err}</p>}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" className="flex-1" disabled={busy}>{initial ? "Enregistrer" : later ? "Prévoir" : "Ajouter"}</Button>
          {!initial && <Button type="button" onClick={() => submit(true)} disabled={busy}>Ajouter et suivant</Button>}
        </div>
      </form>
    </div>,
    document.body,
  );
}
