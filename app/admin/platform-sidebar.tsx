"use client";

import Link from "next/link";
import { ArrowLeft, CheckCircle2, CreditCard, Globe, MessageSquare, Settings, ShieldCheck, Store } from "lucide-react";

type Section = "overview" | "integrations" | "mpesa" | "plans" | "sms-billing" | "reconciliation" | "launch-reviews" | "domains";

export default function PlatformSidebar({ email, active }: { email: string; active: Section }) {
  const links: Array<{ key: Section; label: string; href: string; icon: typeof Store }> = [
    { key: "overview", label: "Superadmin overview", href: "/admin", icon: ShieldCheck },
    { key: "integrations", label: "Provider integrations", href: "/admin/integrations", icon: Settings },
    { key: "mpesa", label: "M-Pesa integration", href: "/admin/integrations/mpesa", icon: CreditCard },
    { key: "plans", label: "Subscription plans", href: "/admin/plans", icon: CreditCard },
    { key: "sms-billing", label: "SMS billing", href: "/admin/sms-billing", icon: MessageSquare },
    { key: "reconciliation", label: "Payment reconciliation", href: "/admin/reconciliation", icon: CheckCircle2 },
    { key: "launch-reviews", label: "Launch reviews", href: "/admin/launch-reviews", icon: CheckCircle2 },
    { key: "domains", label: "Custom domains", href: "/admin/domains", icon: Globe },
  ];
  return <aside className="dashboard-sidebar">
    <Link className="brand" href="/admin"><span className="brand-mark"><Store size={18}/></span><span>MobiWave <strong>Commerce</strong></span></Link>
    <div className="sidebar-label">PLATFORM CONTROL</div>
    {links.map(({ key, label, href, icon: Icon }) => key === active
      ? <div className="sidebar-link active" key={key} aria-current="page"><Icon size={17}/>{label}</div>
      : <Link className="sidebar-link" href={href} key={key}><Icon size={17}/>{label}</Link>)}
    <Link className="sidebar-link" href="/dashboard"><ArrowLeft size={17}/> Merchant dashboard</Link>
    <div className="sidebar-bottom"><div className="user-avatar">A</div><div className="user-details"><b>Platform admin</b><small>{email}</small></div></div>
  </aside>;
}
