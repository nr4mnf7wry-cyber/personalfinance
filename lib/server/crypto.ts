// Chiffrement des champs sensibles (contacts, emplacement des documents, bénéficiaires, notes).
// AES-256-GCM, clé de 32 octets en base64 dans FIELD_ENCRYPTION_KEY (jamais dans le code).
// Sans clé valide : refus explicite — aucune donnée sensible n'est jamais stockée en clair.
//
// Formats :
//  • v1:iv:tag:data          — sans contexte (anciennes valeurs ; toujours lisibles).
//  • v2:k1:iv:tag:data       — AAD = contexte « Table:userId:… » : un chiffré recopié sur une autre
//                              ligne ou un autre utilisateur ne se déchiffre pas. `k1` = identifiant
//                              de la clé (FIELD_ENCRYPTION_KEY) pour une rotation future.
// v2 est écrit dès qu'un appelant fournit un contexte ; sinon v1 (compatibilité).
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const PREFIX = "v1";
const PREFIX_V2 = "v2";
const KEY_ID = "k1";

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

export function encrypt(plain: string | null | undefined, raw?: string, aad?: string): string | null {
  if (plain == null || plain === "") return null;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(raw), iv);
  if (aad != null) c.setAAD(Buffer.from(aad, "utf8"));
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  const parts = [iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")];
  return (aad != null ? [PREFIX_V2, KEY_ID, ...parts] : [PREFIX, ...parts]).join(":");
}

/** Déchiffre v1 (contexte ignoré) ou v2 (le contexte doit être celui de l'écriture, sinon erreur). */
export function decrypt(payload: string | null | undefined, raw?: string, aad?: string): string | null {
  if (!payload) return null;
  const all = payload.split(":");
  const v2 = all[0] === PREFIX_V2;
  if (v2 && all[1] !== KEY_ID) throw new Error("Clé de chiffrement inconnue");
  const [v, iv, tag, data] = v2 ? [all[0], all[2], all[3], all[4]] : all;
  if ((v !== PREFIX && !v2) || !iv || !tag || !data) throw new Error("Format chiffré inconnu");
  const d = createDecipheriv("aes-256-gcm", key(raw), Buffer.from(iv, "base64"));
  if (v2) d.setAAD(Buffer.from(aad ?? "", "utf8"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
}
