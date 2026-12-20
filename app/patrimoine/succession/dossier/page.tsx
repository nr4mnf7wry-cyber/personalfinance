import FamilyFile from "@/components/wealth/FamilyFile";
import { msg } from "@/lib/i18n/app";

export const metadata = { title: msg("app.familyFile.dossier_familial") };

// Page autonome (sans navigation) pensée pour l'impression ou « Enregistrer en PDF » du navigateur :
// aucune dépendance PDF ajoutée, rien n'est envoyé à un service externe.
export default function DossierPage() {
  return <FamilyFile />;
}
