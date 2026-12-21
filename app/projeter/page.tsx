import { redirect } from "next/navigation";

// Les objectifs ont leur propre section (« Projets & objectifs ») : l'ancienne adresse y renvoie.
export default function ProjeterPage() {
  redirect("/objectifs");
}
