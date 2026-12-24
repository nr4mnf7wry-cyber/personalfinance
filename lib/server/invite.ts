import crypto from "crypto";

// Codes d'invitation au foyer : 128 bits d'aléa (base32, 26 caractères), valables 48 h, usage unique.
export const INVITE_TTL_MS = 48 * 3600_000;
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function newInviteCode(bytes = crypto.randomBytes(16)): string {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

/** Saisie tolérante : majuscules, espaces et tirets retirés. */
export const normalizeInviteCode = (s: string) => s.toUpperCase().replace(/[\s-]/g, "");
/** Date de création minimale d'un code encore valable. */
export const inviteCutoff = (now = Date.now()) => new Date(now - INVITE_TTL_MS);
export const inviteExpired = (createdAt: Date, now = Date.now()) => createdAt.getTime() < now - INVITE_TTL_MS;
