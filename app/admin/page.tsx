import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { BlurProvider } from "@/components/layout/BlurToggle";
import Nav from "@/components/layout/Nav";
import AdminDashboard from "@/components/settings/AdminDashboard";
import { isAdminEmail } from "@/lib/admin";
import { authOptions } from "@/lib/auth";
import { msg } from "@/lib/i18n/app";

export default async function AdminPage() {
  const session = await getServerSession(authOptions);
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/dashboard");
  }

  return (
    <BlurProvider>
      <Nav />
      <main id="main" className="max-w-6xl mx-auto px-4 py-8 space-y-8">
        <h1 className="text-2xl font-semibold">{msg("app.admin.superuser")}</h1>
        <AdminDashboard />
      </main>
    </BlurProvider>
  );
}
