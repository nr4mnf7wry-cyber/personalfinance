// Inventaire successoral : (dé)chiffrement des champs sensibles et forme renvoyée au client.
import { decrypt, encrypt } from "@/lib/server/crypto";

export function presentAsset(a: any) {
  const safe = (v: string | null) => { try { return decrypt(v); } catch { return "⚠ illisible (clé de chiffrement modifiée ?)"; } };
  return {
    id: a.id, kind: a.kind, label: a.label, institution: a.institution, linkedType: a.linkedType, linkedId: a.linkedId,
    valueEstimate: a.valueEstimate, ownershipType: a.ownershipType, ownershipPct: a.ownershipPct,
    coOwners: safe(a.coOwnersEnc), contact: safe(a.contactEnc), documentLocation: safe(a.documentLocationEnc), notes: safe(a.notesEnc),
    beneficiaries: (a.beneficiaries ?? []).sort((x: any, y: any) => x.rank - y.rank).map((b: any) => ({ id: b.id, name: safe(b.nameEnc), relation: safe(b.relationEnc), sharePct: b.sharePct, rank: b.rank })),
    updatedAt: a.updatedAt,
  };
}

export function encryptFields(d: { coOwners?: string | null; contact?: string | null; documentLocation?: string | null; notes?: string | null }) {
  const out: Record<string, string | null> = {};
  if (d.coOwners !== undefined) out.coOwnersEnc = encrypt(d.coOwners);
  if (d.contact !== undefined) out.contactEnc = encrypt(d.contact);
  if (d.documentLocation !== undefined) out.documentLocationEnc = encrypt(d.documentLocation);
  if (d.notes !== undefined) out.notesEnc = encrypt(d.notes);
  return out;
}
