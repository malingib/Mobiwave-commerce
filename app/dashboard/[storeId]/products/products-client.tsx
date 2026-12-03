"use client";

import StoreSidebar from "../store-sidebar";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ArrowLeft, Package, Plus, Pencil, X } from "lucide-react";

type Product = { id: string; name: string; slug: string; description: string; sku: string | null; price_minor: number; currency: string; stock_quantity: number | null; status: string };
export default function ProductsClient({ storeId, userName }: { storeId: string; userName: string }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [store, setStore] = useState<{ name: string; slug: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [sku, setSku] = useState("");
  const [stock, setStock] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState("");
  const [editingId, setEditingId] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/stores/${storeId}/products`, { cache: "no-store" }),
      fetch("/api/stores", { cache: "no-store" }),
    ])
      .then(async ([productResponse, storeResponse]) => {
        const productData = await productResponse.json();
        const storeData = await storeResponse.json();
        if (!productResponse.ok) throw new Error(productData.error || "Could not load products.");
        if (active) {
          setProducts(productData.products || []);
          setStore((storeData.stores || []).find((item: { id: string }) => item.id === storeId) || null);
        }
      })
      .catch(error => { if (active) setError(error instanceof Error ? error.message : "Could not load this store."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [storeId]);

  function resetForm() {
    setEditingId(""); setName(""); setSlug(""); setDescription(""); setPrice(""); setSku(""); setStock("");
  }

  function startEditing(product: Product) {
    setEditingId(product.id); setName(product.name); setSlug(product.slug); setDescription(product.description || "");
    setPrice((Number(product.price_minor) / 100).toFixed(2)); setSku(product.sku || "");
    setStock(product.stock_quantity === null ? "" : String(product.stock_quantity)); setError("");
    document.getElementById("product-name")?.focus();
  }

  async function setProductStatus(product: Product, status: "active" | "draft" | "archived") {
    setStatusBusyId(product.id); setError("");
    try {
      const response = await fetch(`/api/stores/${storeId}/products/${product.id}`, { method: "PATCH", headers: {"content-type":"application/json"}, body: JSON.stringify({status}) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update product.");
      setProducts(current=>current.map(item=>item.id===product.id?{...item,...data.product}:item));
    } catch(e) { setError(e instanceof Error ? e.message : "Could not update product."); }
    finally { setStatusBusyId(""); }
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const editing = Boolean(editingId);
      const response = await fetch(editing ? `/api/stores/${storeId}/products/${editingId}` : `/api/stores/${storeId}/products`, {
        method: editing ? "PATCH" : "POST", headers: {"content-type":"application/json"},
        body: JSON.stringify({name,slug,description,price,sku,stock}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || (editing ? "Could not update product." : "Could not save product."));
      setProducts(current=>editing?current.map(item=>item.id===editingId?{...item,...data.product}:item):[data.product,...current]);
      resetForm();
    } catch(e) { setError(e instanceof Error?e.message:"Could not save product."); }
    finally { setBusy(false); }
  }

  return <main className="dashboard-shell"><StoreSidebar storeId={storeId} userName={userName} active="products" /><section className="dashboard-main"><header className="dashboard-topbar"><div><span className="eyebrow">PRODUCT CATALOGUE</span><h1>{store?.name || "Products"}</h1></div><span className="free-pill">{products.length} PRODUCTS</span></header><div className="dashboard-content"><Link className="back-link" href="/dashboard"><ArrowLeft size={15}/> Back to stores</Link>{error&&<p className="form-error dashboard-error" role="alert">{error}</p>}<div className="workspace-grid products-layout"><section className="workspace-panel"><div className="panel-heading"><div><h3>Products</h3><p>Draft products stay hidden from shoppers until published.</p></div><Package size={20}/></div>{loading?<p className="empty-state">Loading products…</p>:products.length===0?<div className="empty-state"><span className="empty-icon"><Package size={22}/></span><b>No products yet</b><p>Add your first product using the form.</p></div>:<div className="product-list">{products.map(product=><article className="product-row" key={product.id}><span className="product-row-icon"><Package size={19}/></span><div className="product-row-info"><b>{product.name}</b><small>{product.sku||product.slug} · {product.stock_quantity===null?"Stock not tracked":`${product.stock_quantity} in stock`}</small></div><div className="product-price"><b>KES {(Number(product.price_minor)/100).toLocaleString("en-KE",{minimumFractionDigits:2,maximumFractionDigits:2})}</b><small>{product.status}</small><div className="product-actions"><button type="button" className="status-toggle" disabled={statusBusyId===product.id||busy} onClick={()=>startEditing(product)}><Pencil size={13}/> Edit</button><button type="button" className="status-toggle" disabled={statusBusyId===product.id||busy} onClick={()=>void setProductStatus(product,product.status==="active"?"draft":"active")}>{statusBusyId===product.id?"Saving…":product.status==="active"?"Unpublish":"Publish"}</button></div></div></article>)}</div>}</section><section className="workspace-panel"><div className="panel-heading"><div><h3>{editingId?"Edit product":"Add a product"}</h3><p>{editingId?"Update product details and save your changes.":"Prices are stored in cents to avoid rounding errors."}</p></div>{editingId?<button type="button" className="status-toggle" onClick={resetForm} aria-label="Cancel editing"><X size={16}/> Cancel</button>:<Plus size={20}/>}</div><form className="auth-form store-form" onSubmit={saveProduct}><label htmlFor="product-name">Product name</label><input id="product-name" value={name} onChange={e=>{setName(e.target.value);if(!editingId&&!slug)setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""));}} maxLength={160} required/><label htmlFor="product-slug">Product address</label><input id="product-slug" value={slug} onChange={e=>setSlug(e.target.value)} maxLength={63} required/><label htmlFor="product-price">Price (KES)</label><input id="product-price" type="number" min="0" step="0.01" value={price} onChange={e=>setPrice(e.target.value)} required/><label htmlFor="product-stock">Stock quantity <span>optional</span></label><input id="product-stock" type="number" min="0" step="1" value={stock} onChange={e=>setStock(e.target.value)}/><label htmlFor="product-sku">SKU <span>optional</span></label><input id="product-sku" value={sku} onChange={e=>setSku(e.target.value)} maxLength={100}/><label htmlFor="product-description">Description <span>optional</span></label><textarea id="product-description" value={description} onChange={e=>setDescription(e.target.value)} rows={3} maxLength={5000}/><button className="button button-dark" disabled={busy}>{busy?"Saving…":editingId?"Save changes":"Save as draft"} {editingId?<Pencil size={16}/>:<Plus size={16}/>}</button></form></section></div><footer className="dashboard-footer">Signed in as {userName} · Product details, stock and publishing can be managed here.</footer></div></section></main>;
}
