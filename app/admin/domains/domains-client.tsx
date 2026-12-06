"use client";

import PlatformSidebar from "../platform-sidebar";
import { useEffect, useState } from "react";
import { Globe } from "lucide-react";

type DomainRow = {
  id: string;
  store_id: string;
  hostname: string;
  status: string;
  verified_at: string | null;
  activated_at: string | null;
  provider_status: string;
  provider_domain_id: string | null;
  dns_status: string;
  tls_status: string;
  is_primary: boolean;
  canonical_target: string | null;
  last_error: string | null;
  created_at: string;
  store_name: string;
  store_slug: string;
};

export default function AdminDomainsClient({ email }: { email: string }) {
  const [domains, setDomains] = useState<DomainRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [providerRefs, setProviderRefs] = useState<Record<string,string>>({});

  async function load() {
    try {
      const response = await fetch("/api/admin/domains", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load domains");
      setDomains(data.domains || []);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load domains"); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    let active = true;
    fetch("/api/admin/domains", { cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load domains");
        if (active) setDomains(data.domains || []);
      })
      .catch(error => { if (active) setError(error instanceof Error ? error.message : "Could not load domains"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function updateLifecycle(domain: DomainRow, change: Record<string, unknown>, success: string) {
    setBusy(domain.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/admin/domains/${domain.id}`, {
        method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(change),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update domain");
      setNotice(success); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update domain"); }
    finally { setBusy(""); }
  }

  async function checkReadiness(domain: DomainRow) {
    setBusy(domain.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/admin/domains/${domain.id}/check`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not check DNS and TLS");
      setNotice(data.success ? "DNS and TLS checks passed." : data.error || "DNS or TLS is not ready yet.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not check DNS and TLS"); }
    finally { setBusy(""); }
  }

  async function setStatus(domain: DomainRow, status: "active" | "disabled") {
    setBusy(domain.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/admin/domains/${domain.id}`, {
        method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update domain");
      setNotice(status === "active" ? "Domain activated for storefront routing." : "Domain disabled.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update domain"); }
    finally { setBusy(""); }
  }

  return <main className="dashboard-shell">
    <PlatformSidebar email={email} active="domains" />
    <section className="dashboard-main">
      <header className="dashboard-topbar"><div><span className="eyebrow">PLATFORM CONTROL</span><h1>Custom domains</h1></div><span className="free-pill">{domains.length} REQUESTS</span></header>
      <div className="dashboard-content">
        {error && <p className="form-error dashboard-error" role="alert">{error}</p>}
        {notice && <p className="success-message dashboard-notice" role="status">{notice}</p>}
        <section className="workspace-panel">
          <div className="panel-heading"><div><h3>Domain activation queue</h3><p>Attach the hostname in Vercel first, then record the provider reference here. This is an operator attestation; this screen does not call the Vercel API. DNS and TLS are checked independently before activation.</p></div><Globe size={20}/></div>
          {loading ? <p className="empty-state">Loading domain requests…</p> : domains.length === 0 ? <p className="empty-state">No custom domain requests yet.</p> : <div className="admin-store-list">
            {domains.map(domain=><article className="admin-store-row" key={domain.id}>
              <div className="store-avatar"><Globe size={18}/></div>
              <div className="admin-store-info"><b>{domain.hostname}</b><small>{domain.store_name} · {domain.store_slug}.shop.mobiwave.co.ke</small><small>Status: {domain.status.replaceAll("_"," ")}</small><small>Vercel: {domain.provider_status} · DNS: {domain.dns_status} · TLS: {domain.tls_status}</small>{domain.canonical_target&&<small>Canonical redirect: {domain.canonical_target}</small>}{domain.last_error&&<small className="form-error">{domain.last_error}</small>}</div>
              {domain.verified_at && domain.provider_status!=="attached" && <div className="domain-provider-attach"><input aria-label="Vercel domain reference" value={providerRefs[domain.id]??domain.hostname} onChange={e=>setProviderRefs(v=>({...v,[domain.id]:e.target.value}))} placeholder="Vercel domain ID or hostname"/><button className="status-toggle" disabled={busy===domain.id||!(providerRefs[domain.id]??domain.hostname).trim()} onClick={()=>void updateLifecycle(domain,{providerStatus:"attached",providerDomainId:(providerRefs[domain.id]??domain.hostname).trim()},"Vercel attachment reference recorded. Run DNS and TLS checks before activation.")}>Record manual attachment</button></div>}
              {domain.provider_status==="attached" && (domain.dns_status!=="ready"||domain.tls_status!=="ready") && <button className="status-toggle" disabled={busy===domain.id} onClick={()=>void checkReadiness(domain)}>{busy===domain.id?"Checking…":"Check DNS + TLS"}</button>}
              {domain.status==="verified" && domain.provider_status==="attached" && domain.dns_status==="ready" && domain.tls_status==="ready" && <button className="status-toggle" disabled={busy===domain.id} onClick={()=>void setStatus(domain,"active")}>{busy===domain.id?"Saving…":"Activate"}</button>}
              {domain.status==="active" && <><button className="status-toggle" disabled={busy===domain.id} onClick={()=>void setStatus(domain,"disabled")}>{busy===domain.id?"Saving…":"Disable"}</button>{!domain.is_primary&&<button className="status-toggle" disabled={busy===domain.id} onClick={()=>void updateLifecycle(domain,{isPrimary:true},"Primary domain updated.")}>Set primary</button>}</>}
              {domain.status==="pending_verification" && <span className="table-status">Awaiting DNS</span>}
              {domain.status==="disabled" && domain.verified_at && <button className="status-toggle" disabled={busy===domain.id} onClick={()=>void setStatus(domain,"active")}>{busy===domain.id?"Saving…":"Reactivate"}</button>}
            </article>)}
          </div>}
        </section>
        <footer className="dashboard-footer">Signed in as {email} · Domain activations are audited.</footer>
      </div>
    </section>
  </main>;
}
