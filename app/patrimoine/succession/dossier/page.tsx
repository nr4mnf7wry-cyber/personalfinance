import FamilyFile from "@/components/FamilyFile";

export const metadata = { title: "Dossier familial" };

// Page autonome (sans navigation) pensée pour l'impression ou « Enregistrer en PDF » du navigateur :
// aucune dépendance PDF ajoutée, rien n'est envoyé à un service externe.
export default function DossierPage() {
  return <FamilyFile />;
}
