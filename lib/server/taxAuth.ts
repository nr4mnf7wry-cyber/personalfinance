import { NextResponse } from "next/server";
import { encryptionAvailable } from "@/lib/server/crypto";

// Données fiscales : personnelles, toujours chiffrées ; lues par l'autre personne d'un compte à deux seulement avec l'accord des deux (taxSharing).
export const NO_KEY = () => NextResponse.json({ error: "Chiffrement non configuré : ajoutez FIELD_ENCRYPTION_KEY avant d'enregistrer des données fiscales." }, { status: 503 });
export const yearOf = (v: string | null) => { const y = Number(v); return Number.isInteger(y) && y >= 2020 && y <= 2100 ? y : null; };
export { encryptionAvailable };
