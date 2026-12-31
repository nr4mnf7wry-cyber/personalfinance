// Compte à deux : lecture et écriture d'un jeu de données complet (fusion, séparation). Les règles sont dans
// lib/couple/dataset.ts (pures, testées) ; ici, seulement la base. Les comptes d'origine ne sont jamais modifiés.
import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { mergeDatasets, missingCharges, splitDataset, suggestPairs, type Choices, type Dataset, type Row } from "@/lib/couple/dataset";
import type { Member } from "@/lib/couple/names";
import { localToday } from "@/lib/dates";
import { prismaBase } from "@/lib/prisma";
import { logRouteError } from "@/lib/server/logError";
import { openLotTax, readLotTax, sealLotTax } from "@/lib/server/lotTaxStore";
import { withReadRetry } from "@/lib/server/readRetry";

type Db = any; // client ou transaction
export const TX = { maxWait: 10_000, timeout: 40_000 } as const;
export const spaceEmail = () => `espace-${randomUUID()}@compte.invalid`;

// ---------- Lecture d'un compte ----------
/** Une connexion qui ne s'ouvre pas est retentée, comme partout ailleurs (lib/server/readRetry). */
const read = <T>(run: () => Promise<T>): Promise<T> => withReadRetry("findMany", run);
/** Tout ce que contient un compte, sauf les données fiscales et de paie (jamais mises en commun) et les cours : recopiés dans la
 *  base (copyPrices) sans passer par ici, des milliers de lignes par compte. Lectures en parallèle : jamais dans une transaction,
 *  `stateOf` dit ensuite si le compte a changé entre-temps. */
export async function readDataset(userId: string): Promise<Dataset> {
  const db: Db = prismaBase, where = { userId }; const asc = { orderBy: { createdAt: "asc" } } as const, ranked = { orderBy: [{ order: "asc" }, { createdAt: "asc" }] };
  const [categories, balances, entries, days, planned, fixedCosts, instruments, transactions, dividends, assets, debts, accounts, goals, monthFlows, versions, drivers, events, scenarios] = await Promise.all(([
    ["category", ranked], ["monthBalance"], ["monthEntry"], ["dayEntry"], ["plannedItem"], ["fixedCost", asc], ["instrument", asc], ["transaction"], ["dividend"],
    ["privateInvestment", { ...asc, include: { valuations: true } }], ["debt", { ...asc, include: { prepayments: true } }], ["bankAccount", ranked],
    ["goal", { ...asc, include: { lines: { orderBy: { order: "asc" } }, contributions: true } }], ["monthFlow"],
    ["planVersion", { include: { lines: { orderBy: { order: "asc" }, include: { cells: true } } } }], ["planDriver"], ["lifeEvent", asc], ["scenario", asc],
  ] as [string, object?][]).map(([table, more]) => read<Row[]>(() => db[table].findMany({ where, ...more }))));
  const [planSettings, user] = await Promise.all([read(() => prismaBase.planSettings.findUnique({ where })), read(() => prismaBase.user.findUnique({ where: { id: userId }, select: { preferences: true } }))]);
  return { categories, balances, entries, days, planned, fixedCosts, instruments, prices: [], dividends, assets, debts, accounts, goals, monthFlows, versions, drivers, events, scenarios,
    transactions: transactions.map((t: Row) => ({ ...openLotTax(t as any, readLotTax(t as any)) })), planSettings: (planSettings?.data as Row | undefined) ?? null, preferences: (user?.preferences as Row | null) ?? null };
}

// Tables lues par readDataset ; celles sans userId passent par leur ligne parente
const OWN = ["Category", "MonthBalance", "MonthEntry", "DayEntry", "PlannedItem", "FixedCost", "Instrument", "Transaction", "Dividend", "PrivateInvestment", "Debt", "BankAccount", "Goal", "MonthFlow", "PlanVersion", "PlanDriver", "LifeEvent", "Scenario", "PlanSettings"];
const CHILD: [table: string, key: string, parent: string][] = [["PrivateInvestmentValuation", "investmentId", "PrivateInvestment"], ["DebtPrepayment", "debtId", "Debt"], ["GoalLine", "goalId", "Goal"], ["GoalContribution", "goalId", "Goal"], ["PlanLine", "versionId", "PlanVersion"]];
/** Réglages d'affichage : ils ne changent aucun chiffre de la copie. */
const DISPLAY = ["lastSimulation", "dashboard", "onboardingDismissed", "goalsPlanMigrationSeenAt", "categoryCleanupDismissed", "dismissedProjectSuggestions", "monthEndReflection"];
/** Empreinte du contenu de ces comptes, calculée par la base en une requête (aucune ligne n'est transférée). Hors date de
 *  modification, réglages d'affichage et cours (lus dans les comptes d'origine) : rouvrir une page ne la change pas. */
export async function stateOf(db: Db, ids: string[], extra: unknown = null): Promise<string> {
  const q = (t: string) => Prisma.raw(`"${t}"`), of = Prisma.sql`IN (${Prisma.join(ids)})`;
  const sum = (table: string, where: Prisma.Sql) => Prisma.sql`SELECT ${table} AS t, count(*)::text || ':' || coalesce(sum(hashtextextended((to_jsonb(x) - 'updatedAt')::text, 0)::numeric), 0)::text AS h FROM ${q(table)} x WHERE ${where}`;
  const parts = [...OWN.map((t) => sum(t, Prisma.sql`x."userId" ${of}`)), ...CHILD.map(([t, key, parent]) => sum(t, Prisma.sql`x.${q(key)} IN (SELECT id FROM ${q(parent)} WHERE "userId" ${of})`)),
    sum("PlanCell", Prisma.sql`x."lineId" IN (SELECT l.id FROM "PlanLine" l JOIN "PlanVersion" v ON v.id = l."versionId" WHERE v."userId" ${of})`),
    Prisma.sql`SELECT 'User' AS t, coalesce(sum(hashtextextended(id || coalesce((preferences - ${DISPLAY}::text[])::text, ''), 0)::numeric), 0)::text AS h FROM "User" WHERE id ${of}`];
  const [row] = (await read(() => db.$queryRaw(Prisma.sql`SELECT string_agg(t || '=' || h, ';' ORDER BY t) AS state FROM (${Prisma.join(parts, " UNION ALL ")}) s`))) as { state: string }[];
  return createHash("sha256").update(JSON.stringify([ids, extra, row.state])).digest("hex");
}

/** Cours des titres copiés : recopiés par la base, sans aller-retour. Deux titres réunis : le cours du premier compte l'emporte. */
async function copyPrices(db: Db, titles: Record<string, string[]>): Promise<void> {
  const map = Object.entries(titles).flatMap(([n, olds]) => olds.map((o, k) => ({ n, o, k }))); if (!map.length) return;
  await db.$executeRaw`INSERT INTO "PriceHistory" (id, "instrumentId", date, price, currency, source, "createdAt")
    SELECT gen_random_uuid()::text, m.n, p.date, p.price, p.currency, p.source, p."createdAt" FROM jsonb_to_recordset(${JSON.stringify(map)}::text::jsonb) AS m(n text, o text, k int) JOIN "PriceHistory" p ON p."instrumentId" = m.o
    ORDER BY m.k ON CONFLICT ("instrumentId", date, source) DO NOTHING`;
}

// ---------- Écriture d'une copie ----------
const JSON_NULL = undefined; // colonne JSON absente : laissée à NULL
const drop = (r: Row, ...keys: string[]) => { const out = { ...r }; for (const k of [...keys, "updatedAt"]) delete out[k]; for (const k of Object.keys(out)) if (out[k] === null && JSON_COLUMNS.has(k)) out[k] = JSON_NULL; return out; };
const JSON_COLUMNS = new Set(["accountBalances", "overrides", "contributionOverrides", "sources", "closingSummary", "distribution", "reflection", "checks", "months", "pastShare", "past"]);

/** `prices` : faux pour un aperçu, qui lit les cours dans les comptes d'origine. */
export async function writeDataset(db: Db, userId: string, d: Dataset, prices = true): Promise<void> {
  const put = async (table: any, rows: Row[]) => { for (let i = 0; i < rows.length; i += 500) await table.createMany({ data: rows.slice(i, i + 500) }); };
  const mine = (rows: Row[], ...omit: string[]) => rows.map((r) => ({ ...drop(r, ...omit), userId }));
  // Ordre = celui des clés étrangères
  await put(db.category, mine(d.categories));
  await put(db.bankAccount, mine(d.accounts));
  await put(db.instrument, mine(d.instruments));
  if (prices && d.titles) await copyPrices(db, d.titles);
  await put(db.transaction, d.transactions.map((t) => ({ ...drop(t), userId, ...sealLotTax(userId, { taxableBenefit: t.taxableBenefit ?? null, benefitTaxYear: t.benefitTaxYear ?? null, payrollTaxWithheld: t.payrollTaxWithheld ?? null }) })));
  await put(db.dividend, mine(d.dividends));
  await put(db.privateInvestment, mine(d.assets, "valuations"));
  await put(db.privateInvestmentValuation, d.assets.flatMap((a) => (a.valuations as Row[]).map((v) => ({ ...drop(v), investmentId: a.id }))));
  await put(db.debt, mine(d.debts, "prepayments"));
  await put(db.debtPrepayment, d.debts.flatMap((a) => (a.prepayments as Row[]).map((p) => ({ ...drop(p), debtId: a.id }))));
  await put(db.goal, mine(d.goals, "lines", "contributions"));
  await put(db.goalLine, d.goals.flatMap((g) => (g.lines as Row[]).map((l) => ({ ...drop(l), goalId: g.id }))));
  await put(db.goalContribution, d.goals.flatMap((g) => (g.contributions as Row[]).map((c) => ({ ...drop(c), goalId: g.id }))));
  await put(db.fixedCost, mine(d.fixedCosts));
  await put(db.monthEntry, mine(d.entries));
  await put(db.monthBalance, mine(d.balances, "id"));
  await put(db.dayEntry, mine(d.days));
  await put(db.plannedItem, mine(d.planned));
  await put(db.monthFlow, mine(d.monthFlows, "id"));
  await put(db.planVersion, mine(d.versions, "lines"));
  await put(db.planLine, d.versions.flatMap((v) => (v.lines as Row[]).map((l) => ({ ...drop(l, "cells"), versionId: v.id }))));
  await put(db.planCell, d.versions.flatMap((v) => (v.lines as Row[]).flatMap((l) => (l.cells as Row[]).map((c) => ({ ...drop(c, "id"), lineId: l.id })))));
  await put(db.planDriver, mine(d.drivers));
  await put(db.lifeEvent, mine(d.events));
  await put(db.scenario, mine(d.scenarios));
  if (d.planSettings) await db.planSettings.create({ data: { userId, data: d.planSettings } });
  if (d.preferences) await db.user.update({ where: { id: userId }, data: { preferences: d.preferences } });
}

export const newSpace = (db: Db, name: string, email = spaceEmail()): Promise<{ id: string }> => db.user.create({ data: { email, passwordHash: "!", name, isSpace: true }, select: { id: true } });

export const pairKey = (p: { kind: string; a: string; b: string }) => `${p.kind}|${p.a}|${p.b}`;
/** Adresse technique des aperçus d'un foyer : retrouvés, et effacés, même quand le foyer n'en montre plus aucun. */
export const previewEmails = (householdId: string) => `apercu-${householdId}-`;
/** Aperçu d'une fusion prévue (lib/server/couplePreview) : effacé quand elle a lieu, est annulée, ou quand l'un quitte le foyer. */
export async function dropPreview(db: Db, householdId: string): Promise<void> {
  const h = await db.household.findUnique({ where: { id: householdId }, select: { previewUserId: true } }); if (!h) return;
  if (h.previewUserId) await db.household.update({ where: { id: householdId }, data: { previewUserId: null, previewHash: null, previewTitles: Prisma.DbNull } });
  await db.user.deleteMany({ where: { isSpace: true, OR: [{ email: { startsWith: previewEmails(householdId) } }, ...(h.previewUserId ? [{ id: h.previewUserId }] : [])] } });
}

/** Un compte a changé pendant sa copie : rien n'est gardé, on recommence avec les bons chiffres. */
class Changed extends Error {}
/** Une instance arrêtée au milieu d'une copie ne garde pas les autres en attente : la base annule son travail. */
export async function shortLocks(tx: Db): Promise<void> { await tx.$executeRaw`SELECT set_config('lock_timeout', '8s', true), set_config('idle_in_transaction_session_timeout', '20s', true)`; }
/** Copie d'un compte vers un autre : lue avant (vite, sans rien bloquer), écrite d'un bloc ou pas du tout. `run` appelle `same()`
 *  juste avant de rendre la copie visible : un montant saisi entre-temps n'est jamais perdu. */
async function copying<T, D>(ids: string[], load: () => Promise<D>, run: (tx: Db, d: D, same: () => Promise<void>) => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    const state = await stateOf(prismaBase, ids); const d = await load();
    try { return await prismaBase.$transaction(async (tx) => { await shortLocks(tx); return run(tx, d, async () => { if ((await stateOf(tx, ids)) !== state) throw new Changed(); }); }, TX); }
    catch (err) { if (!(err instanceof Changed) || tries >= 4) throw err; }
  }
}

const merging = new Map<string, Promise<string>>(); // plusieurs onglets ouverts le jour prévu : une seule fusion par instance
/** Fusion : `members[0]` a proposé, `members[1]` confirme. Tout est écrit d'un bloc ou pas du tout. */
export function mergeAccounts(householdId: string, members: [Member, Member], choices: Choices, from: string, /** fusion programmée : doublons déjà proposés quand elle a été confirmée */ seen?: string[]): Promise<string> {
  const p = merging.get(householdId) ?? merge(householdId, members, choices, from, seen).finally(() => merging.delete(householdId));
  merging.set(householdId, p); return p;
}
async function merge(householdId: string, members: [Member, Member], choices: Choices, from: string, seen?: string[]): Promise<string> {
  const done = async (db: Db) => (await db.household.findUnique({ where: { id: householdId }, select: { spaceUserId: true } }))?.spaceUserId as string | null | undefined;
  const already = await done(prismaBase); if (already) return already;
  const us = await prismaBase.user.findMany({ where: { id: { in: members.map((m) => m.id) }, householdId }, select: { id: true, spaceId: true } });
  const ids = members.map((m) => { const u = us.find((x) => x.id === m.id); if (!u) throw new Error("Membre absent du foyer"); return u.spaceId ?? u.id; });
  const id = await copying(ids, () => Promise.all(ids.map(readDataset)), async (tx, [A, B], same) => {
    // Une seule fusion à la fois (deux personnes qui ouvrent le site le jour prévu)
    await tx.$queryRaw`SELECT id FROM "Household" WHERE id = ${householdId} FOR UPDATE`; const other = await done(tx); if (other) return other;
    const space = await newSpace(tx, members.map((m) => m.name).join(" et "));
    await writeDataset(tx, space.id, mergeDatasets(A, B, choices, members, randomUUID, from));
    // Doublons possibles apparus depuis les réponses (fusion programmée) : signalés, jamais réunis d'office
    const known = new Set(seen); const name = (d: Dataset, kind: string, id: string) => (kind === "cost" ? id : [...d.assets, ...d.debts, ...d.accounts, ...d.goals].find((r) => r.id === id)?.name ?? id);
    const toCheck = !seen ? [] : suggestPairs(A, B).filter((p) => !known.has(pairKey(p))).map((p) => ({ kind: p.kind, a: name(A, p.kind, p.a), b: name(B, p.kind, p.b) }));
    await same();
    await tx.household.update({ where: { id: householdId }, data: { spaceUserId: space.id, mergedAt: new Date(), chargesAt: new Date(), taxSharing: Prisma.DbNull, mergeFrom: from, mergeChoices: Prisma.DbNull, mergeConfirmedBy: null, mergeToCheck: toCheck.length ? toCheck : Prisma.DbNull, mergeRequestedBy: null, mergeRequestedAt: null } });
    await tx.user.updateMany({ where: { id: { in: members.map((m) => m.id) } }, data: { spaceId: space.id } });
    return space.id;
  });
  await dropPreview(prismaBase, householdId).catch((err) => logRouteError("aperçu à effacer", err)); // après : la fusion n'attend pas ce ménage
  return id;
}

/** Comptes réunis avant que les charges de même intitulé soient complétées (lib/couple/dataset.missingCharges) : fait une fois. */
export async function completeCharges(h: { id: string; spaceUserId: string; from: string }, members: Member[], actorId: string): Promise<void> {
  if (!(await prismaBase.household.updateMany({ where: { id: h.id, chargesAt: null }, data: { chargesAt: new Date() } })).count) return;
  try {
    const now = localToday().slice(0, 7); const [year, month] = (h.from > now ? h.from : now).split("-").map(Number);
    const rows = missingCharges(await readDataset(h.spaceUserId), members, h.from).map((c) => ({ ...c, id: randomUUID(), userId: h.spaceUserId, startYear: year, startMonth: month }) as Row); if (!rows.length) return;
    await prismaBase.$transaction([prismaBase.fixedCost.createMany({ data: rows as any }), prismaBase.changeLog.createMany({ data: rows.map((c) => ({ userId: h.spaceUserId, actorId, model: "FixedCost", recordId: c.id, action: "auto", label: c.name, changes: [{ f: "Montant", from: null, to: c.amount, t: "eur" }] })) })]);
  } catch (err) { await prismaBase.household.update({ where: { id: h.id }, data: { chargesAt: null } }).catch(() => {}); throw err; }
}

/** Séparation : chacun reçoit un compte personnel avec les chiffres de sa vue. L'espace commun est gardé tel quel. */
export async function separateAccounts(householdId: string, spaceId: string, members: Member[]): Promise<void> {
  await copying([spaceId], () => readDataset(spaceId), async (tx, S, same) => {
    const h = await tx.household.findUnique({ where: { id: householdId }, select: { mergeFrom: true, spaceUserId: true } }); if (h?.spaceUserId !== spaceId) return; // déjà fait par l'autre personne
    const owns: [string, string][] = [];
    for (const m of members) { const own = await newSpace(tx, m.name); await writeDataset(tx, own.id, splitDataset(S, m, randomUUID, h.mergeFrom ?? null)); owns.push([m.id, own.id]); }
    await same();
    for (const [id, own] of owns) await tx.user.update({ where: { id }, data: { spaceId: own } });
    await tx.household.update({ where: { id: householdId }, data: { spaceUserId: null, mergedAt: null, mergeFrom: null, mergeToCheck: Prisma.DbNull, taxSharing: Prisma.DbNull } });
  });
}
