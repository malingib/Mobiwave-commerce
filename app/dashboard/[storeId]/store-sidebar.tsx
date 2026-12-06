"use client";

import Link from "next/link";
import { ArrowLeft, CreditCard, Globe, MessageCircle, Package, Settings, Store, ClipboardList, LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";

type Section = "stores" | "products" | "orders" | "inbox" | "billing" | "domains" | "mpesa" | "onboarding";

export default function StoreSidebar({ storeId, userName, active }: { storeId: string; userName: string; active: Section }) {
  const links: Array<{ key: Section; label: string; href: string; icon: typeof Store }> = [
    { key: "stores", label: "All stores", href: "/dashboard", icon: ArrowLeft },
    { key: "products", label: "Products", href: `/dashboard/${storeId}/products`, icon: Package },
    { key: "orders", label: "Orders", href: `/dashboard/${storeId}/orders`, icon: ClipboardList },
    { key: "inbox", label: "Unified inbox", href: `/dashboard/${storeId}/inbox`, icon: MessageCircle },
    { key: "billing", label: "Billing & wallet", href: `/dashboard/${storeId}/billing`, icon: CreditCard },
    { key: "domains", label: "Custom domains", href: `/dashboard/${storeId}/domains`, icon: Globe },
    { key: "mpesa", label: "M-Pesa settings", href: `/dashboard/${storeId}/integrations/mpesa`, icon: Settings },
    { key: "onboarding", label: "Launch checklist", href: `/dashboard/${storeId}/onboarding`, icon: ClipboardList },
  ];
  return <aside className="dashboard-sidebar">
    <Link className="brand" href="/dashboard"><span className="brand-mark"><Store size={18}/></span><span>MobiWave <strong>Commerce</strong></span></Link>
    <div className="sidebar-label">STORE MANAGEMENT</div>
    {links.map(({ key, label, href, icon: Icon }) => key === active
      ? <div className="sidebar-link active" key={key} aria-current="page"><Icon size={17}/>{label}</div>
      : <Link className="sidebar-link" href={href} key={key}><Icon size={17}/>{label}</Link>)}
    <div className="sidebar-bottom">
      <div className="user-avatar">{userName.slice(0,1).toUpperCase()}</div>
      <div className="user-details"><b>{userName}</b><small>Store workspace</small></div>
      <button className="icon-button" aria-label="Sign out" onClick={async()=>{await authClient.signOut();window.location.assign("/");}}><LogOut size={16}/></button>
    </div>
  </aside>;
}
