// Compte à deux : lecture et écriture d'un jeu de données complet (fusion, séparation). Les règles sont dans
// lib/couple/dataset.ts (pures, testées) ; ici, seulement la base. Les comptes d'origine ne sont jamais modifiés.
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { mergeDatasets, missingCharges, splitDataset, suggestPairs, type Choices, type Dataset, type Row } from "@/lib/couple/dataset";
import type { Member } from "@/lib/couple/names";
import { localToday } from "@/lib/dates";
import { prismaBase } from "@/lib/prisma";
import { openLotTax, readLotTax, sealLotTax } from "@/lib/server/lotTaxStore";

type Db = any; // client ou transaction
export const TX = { maxWait: 10_000, timeout: 55_000 } as const;
export const spaceEmail = () => `espace-${randomUUID()}@compte.invalid`;

/** Tout ce que contient un compte, sauf les données fiscales et de paie (jamais mises en commun). */
export async function readDataset(db: Db, userId: string): Promise<Dataset> {
  const where = { userId }; const asc = { orderBy: { createdAt: "asc" } } as const;
  const [categories, balances, entries, days, planned, fixedCosts, instruments, prices, transactions, dividends] = [
    await db.category.findMany({ where, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }), await db.monthBalance.findMany({ where }), await db.monthEntry.findMany({ where }), await db.dayEntry.findMany({ where }), await db.plannedItem.findMany({ where }),
    await db.fixedCost.findMany({ where, ...asc }), await db.instrument.findMany({ where, ...asc }), await db.priceHistory.findMany({ where: { instrument: { userId } } }), await db.transaction.findMany({ where }), await db.dividend.findMany({ where }),
  ];
  const assets = await db.privateInvestment.findMany({ where, ...asc, include: { valuations: true } }), debts = await db.debt.findMany({ where, ...asc, include: { prepayments: true } });
  const accounts = await db.bankAccount.findMany({ where, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }), goals = await db.goal.findMany({ where, ...asc, include: { lines: { orderBy: { order: "asc" } }, contributions: true } });
  const monthFlows = await db.monthFlow.findMany({ where }), versions = await db.planVersion.findMany({ where, include: { lines: { orderBy: { order: "asc" }, include: { cells: true } } } });
  const drivers = await db.planDriver.findMany({ where }), events = await db.lifeEvent.findMany({ where, ...asc }), scenarios = await db.scenario.findMany({ where, ...asc });
  const planSettings = await db.planSettings.findUnique({ where }), user = await db.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  return { categories, balances, entries, days, planned, fixedCosts, instruments, prices, dividends, assets, debts, accounts, goals, monthFlows, versions, drivers, events, scenarios,
    transactions: transactions.map((t: Row) => ({ ...openLotTax(t as any, readLotTax(t as any)) })), planSettings: planSettings?.data ?? null, preferences: (user?.preferences as Row | null) ?? null };
}

const JSON_NULL = undefined; // colonne JSON absente : laissée à NULL
const drop = (r: Row, ...keys: string[]) => { const out = { ...r }; for (const k of [...keys, "updatedAt"]) delete out[k]; for (const k of Object.keys(out)) if (out[k] === null && JSON_COLUMNS.has(k)) out[k] = JSON_NULL; return out; };
const JSON_COLUMNS = new Set(["accountBalances", "overrides", "contributionOverrides", "sources", "closingSummary", "distribution", "reflection", "checks", "months", "pastShare", "past"]);

export async function writeDataset(db: Db, userId: string, d: Dataset): Promise<void> {
  const put = async (table: any, rows: Row[]) => { for (let i = 0; i < rows.length; i += 500) await table.createMany({ data: rows.slice(i, i + 500) }); };
  const mine = (rows: Row[], ...omit: string[]) => rows.map((r) => ({ ...drop(r, ...omit), userId }));
  // Ordre = celui des clés étrangères
  await put(db.category, mine(d.categories));
  await put(db.bankAccount, mine(d.accounts));
  await put(db.instrument, mine(d.instruments));
  await put(db.priceHistory, d.prices.map((p) => drop(p)));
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

export const newSpace = (db: Db, name: string): Promise<{ id: string }> => db.user.create({ data: { email: spaceEmail(), passwordHash: "!", name, isSpace: true }, select: { id: true } });

export const pairKey = (p: { kind: string; a: string; b: string }) => `${p.kind}|${p.a}|${p.b}`;
/** Aperçu d'une fusion prévue (lib/server/couplePreview) : effacé quand elle a lieu, est annulée, ou quand l'un quitte le foyer. */
export async function dropPreview(db: Db, householdId: string): Promise<void> {
  const h = await db.household.findUnique({ where: { id: householdId }, select: { previewUserId: true } }); if (!h?.previewUserId) return;
  await db.household.update({ where: { id: householdId }, data: { previewUserId: null, previewHash: null } }); await db.user.deleteMany({ where: { id: h.previewUserId, isSpace: true } });
}
/** Fusion : `members[0]` a proposé, `members[1]` confirme. Tout est écrit d'un bloc ou pas du tout. */
export async function mergeAccounts(householdId: string, members: [Member, Member], choices: Choices, from: string, /** fusion programmée : doublons déjà proposés quand elle a été confirmée */ seen?: string[]): Promise<string> {
  return prismaBase.$transaction(async (tx) => {
    // Une seule fusion à la fois (deux personnes qui ouvrent le site le jour prévu)
    await tx.$queryRaw`SELECT id FROM "Household" WHERE id = ${householdId} FOR UPDATE`;
    const done = await tx.household.findUnique({ where: { id: householdId }, select: { spaceUserId: true } }); if (done?.spaceUserId) return done.spaceUserId;
    const us = await tx.user.findMany({ where: { id: { in: members.map((m) => m.id) }, householdId }, select: { id: true, spaceId: true } });
    const source = (m: Member) => { const u = us.find((x) => x.id === m.id); if (!u) throw new Error("Membre absent du foyer"); return u.spaceId ?? u.id; };
    const A = await readDataset(tx, source(members[0])), B = await readDataset(tx, source(members[1]));
    const space = await newSpace(tx, members.map((m) => m.name).join(" et "));
    await writeDataset(tx, space.id, mergeDatasets(A, B, choices, members, randomUUID, from));
    // Doublons possibles apparus depuis les réponses (fusion programmée) : signalés, jamais réunis d'office
    const known = new Set(seen); const name = (d: Dataset, kind: string, id: string) => (kind === "cost" ? id : [...d.assets, ...d.debts, ...d.accounts, ...d.goals].find((r) => r.id === id)?.name ?? id);
    const toCheck = !seen ? [] : suggestPairs(A, B).filter((p) => !known.has(pairKey(p))).map((p) => ({ kind: p.kind, a: name(A, p.kind, p.a), b: name(B, p.kind, p.b) }));
    await tx.household.update({ where: { id: householdId }, data: { spaceUserId: space.id, mergedAt: new Date(), chargesAt: new Date(), taxSharing: Prisma.DbNull, mergeFrom: from, mergeChoices: Prisma.DbNull, mergeConfirmedBy: null, mergeToCheck: toCheck.length ? toCheck : Prisma.DbNull, mergeRequestedBy: null, mergeRequestedAt: null } });
    await tx.user.updateMany({ where: { id: { in: members.map((m) => m.id) } }, data: { spaceId: space.id } });
    await dropPreview(tx, householdId);
    return space.id;
  }, TX);
}

/** Comptes réunis avant que les charges de même intitulé soient complétées (lib/couple/dataset.missingCharges) : fait une fois. */
export async function completeCharges(h: { id: string; spaceUserId: string; from: string }, members: Member[], actorId: string): Promise<void> {
  if (!(await prismaBase.household.updateMany({ where: { id: h.id, chargesAt: null }, data: { chargesAt: new Date() } })).count) return;
  try {
    const now = localToday().slice(0, 7); const [year, month] = (h.from > now ? h.from : now).split("-").map(Number);
    const rows = missingCharges(await readDataset(prismaBase, h.spaceUserId), members, h.from).map((c) => ({ ...c, id: randomUUID(), userId: h.spaceUserId, startYear: year, startMonth: month }) as Row); if (!rows.length) return;
    await prismaBase.$transaction([prismaBase.fixedCost.createMany({ data: rows as any }), prismaBase.changeLog.createMany({ data: rows.map((c) => ({ userId: h.spaceUserId, actorId, model: "FixedCost", recordId: c.id, action: "auto", label: c.name, changes: [{ f: "Montant", from: null, to: c.amount, t: "eur" }] })) })]);
  } catch (err) { await prismaBase.household.update({ where: { id: h.id }, data: { chargesAt: null } }).catch(() => {}); throw err; }
}

/** Séparation : chacun reçoit un compte personnel avec les chiffres de sa vue. L'espace commun est gardé tel quel. */
export async function separateAccounts(householdId: string, spaceId: string, members: Member[]): Promise<void> {
  await prismaBase.$transaction(async (tx) => {
    const S = await readDataset(tx, spaceId); const h = await tx.household.findUnique({ where: { id: householdId }, select: { mergeFrom: true } });
    for (const m of members) {
      const own = await newSpace(tx, m.name);
      await writeDataset(tx, own.id, splitDataset(S, m, randomUUID, h?.mergeFrom ?? null));
      await tx.user.update({ where: { id: m.id }, data: { spaceId: own.id } });
    }
    await tx.household.update({ where: { id: householdId }, data: { spaceUserId: null, mergedAt: null, mergeFrom: null, mergeToCheck: Prisma.DbNull, taxSharing: Prisma.DbNull } });
  }, TX);
}
