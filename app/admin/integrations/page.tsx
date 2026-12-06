import PlatformSidebar from "../platform-sidebar";
import { redirect } from "next/navigation";
import { getSuperAdmin } from "@/lib/admin";
import ProviderConfigClient from "./provider-config-client";

export const dynamic = "force-dynamic";

export default async function PlatformIntegrationsPage() {
  const user = await getSuperAdmin();
  if (!user) redirect("/admin");
  return <main className="dashboard-shell">
    <PlatformSidebar email={user.email} active="integrations" />
    <section className="dashboard-main">
      <header className="dashboard-topbar"><div><span className="eyebrow">PLATFORM CONTROL</span><h1>Provider integrations</h1></div></header>
      <div className="dashboard-content">
        <ProviderConfigClient />
        <footer className="dashboard-footer">Platform application credentials are encrypted at rest and write-only. Infrastructure secrets are not configurable here.</footer>
      </div>
    </section>
  </main>;
}
