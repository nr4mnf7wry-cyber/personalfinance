// Chiffrement des champs sensibles (contacts, emplacement des documents, bénéficiaires, notes).
// AES-256-GCM, clé de 32 octets en base64 dans FIELD_ENCRYPTION_KEY (jamais dans le code).
// Sans clé valide : refus explicite — aucune donnée sensible n'est jamais stockée en clair.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const PREFIX = "v1";

export class EncryptionUnavailable extends Error {
  constructor() { super("Chiffrement non configuré (FIELD_ENCRYPTION_KEY manquante ou invalide) : données sensibles non enregistrées."); }
}

function key(raw = process.env.FIELD_ENCRYPTION_KEY): Buffer {
  const k = raw ? Buffer.from(raw, "base64") : Buffer.alloc(0);
  if (k.length !== 32) throw new EncryptionUnavailable();
  return k;
}

export function encryptionAvailable(raw = process.env.FIELD_ENCRYPTION_KEY) {
  try { key(raw); return true; } catch { return false; }
}

export function encrypt(plain: string | null | undefined, raw?: string): string | null {
  if (plain == null || plain === "") return null;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(raw), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [PREFIX, iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(":");
}

export function decrypt(payload: string | null | undefined, raw?: string): string | null {
  if (!payload) return null;
  const [v, iv, tag, data] = payload.split(":");
  if (v !== PREFIX || !iv || !tag || !data) throw new Error("Format chiffré inconnu");
  const d = createDecipheriv("aes-256-gcm", key(raw), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
}
