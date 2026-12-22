"use client";

import Link from "next/link";
import Image from "next/image";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ShoppingBag, Store } from "lucide-react";

type Product = { id:string; name:string; slug:string; description:string; price_minor:number; currency:string; stock_quantity:number|null; image_url:string|null };
type StoreInfo = {
  id:string; name:string; slug:string; currency:string;
  fulfillment_mode:"delivery"|"pickup"|"both"; delivery_instructions:string; pickup_instructions:string;
  payment_methods:string[]; payment_instructions:string; terms_policy:string; privacy_policy:string; returns_policy:string;
};
export default function StorefrontClient({ slug }: { slug: string }) {
  const [store,setStore]=useState<StoreInfo|null>(null);
  const [products,setProducts]=useState<Product[]>([]);
  const [cart,setCart]=useState<Record<string,number>>({});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [customerName,setCustomerName]=useState("");
  const [customerPhone,setCustomerPhone]=useState("");
  const [customerEmail,setCustomerEmail]=useState("");
  const [address,setAddress]=useState("");
  const [fulfillmentMethod,setFulfillmentMethod]=useState<"delivery"|"pickup">("delivery");
  const [paymentMethod,setPaymentMethod]=useState("cash_on_delivery");
  const [acceptPolicies,setAcceptPolicies]=useState(false);
  const [busy,setBusy]=useState(false);
  const [checkoutKey,setCheckoutKey]=useState("");
  const [order,setOrder]=useState<{orderNumber:string|number;totalMinor:number;currency:string}|null>(null);

  useEffect(()=>{if(!slug)return;let active=true;fetch(`/api/public/stores/${encodeURIComponent(slug)}`).then(async r=>{const data=await r.json();if(!r.ok)throw new Error(data.error||"Store not found");if(active){setStore(data.store);setProducts(data.products||[]);setFulfillmentMethod(data.store.fulfillment_mode==="pickup"?"pickup":"delivery");setPaymentMethod(data.store.payment_methods?.[0]||"cash_on_delivery");}}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Store not found");}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[slug]);
  const cartItems=useMemo(()=>products.filter(p=>cart[p.id]>0).map(p=>({...p,quantity:cart[p.id]})),[products,cart]);
  const total=cartItems.reduce((sum,p)=>sum+Number(p.price_minor)*p.quantity,0);
  const formatMoney=(minor:number)=>new Intl.NumberFormat("en-KE",{style:"currency",currency:store?.currency||"KES",maximumFractionDigits:2}).format(minor/100);
  const fulfillmentOptions=store?.fulfillment_mode==="both"?["delivery","pickup"]:store?.fulfillment_mode==="pickup"?["pickup"]:["delivery"];
  const paymentOptions=store?.payment_methods||[];
  function changeQty(id:string,delta:number){setCart(old=>{const next={...old};const value=(next[id]||0)+delta;if(value<=0)delete next[id];else next[id]=Math.min(100,value);return next;});setCheckoutKey("");}
  async function checkout(event:FormEvent<HTMLFormElement>){event.preventDefault();setError("");setBusy(true);const key=checkoutKey||crypto.randomUUID();setCheckoutKey(key);try{const response=await fetch(`/api/public/stores/${encodeURIComponent(slug)}/checkout`,{method:"POST",headers:{"content-type":"application/json","idempotency-key":key},body:JSON.stringify({customerName,customerPhone,customerEmail,address,fulfillmentMethod,paymentMethod,acceptPolicies,items:cartItems.map(p=>({productId:p.id,quantity:p.quantity}))})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Checkout failed");setOrder(data.order);setCart({});setCheckoutKey("");setAcceptPolicies(false);}catch(e){setError(e instanceof Error?e.message:"Could not place your order. Retry without changing your cart to safely check the same request.");}finally{setBusy(false);}}
  return <main className="shop-page">
    <header className="shop-header"><Link className="shop-brand" href="/"><span className="brand-mark"><ShoppingBag size={18}/></span><span>Powered by <b>MobiWave Commerce</b></span></Link><span className="shop-secure"><Store size={14}/>{store?.name||"Storefront"}</span></header>
    {loading?<div className="shop-message">Loading this store…</div>:error&&!store?<div className="shop-message"><h1>We couldn&apos;t find this store.</h1><p>{error}</p><Link href="/">Return to MobiWave Commerce</Link></div>:store?<>
      <section className="shop-hero"><span className="eyebrow">INDEPENDENT BUSINESS</span><h1>{store.name}</h1><p>Browse the collection and place your order securely.</p></section>
      {order?<section className="order-success"><CheckCircle2 size={34}/><h2>Order received</h2><p>Your order number is <b>#{order.orderNumber}</b>.</p><strong>{formatMoney(order.totalMinor)}</strong><p>The store will contact you to confirm fulfilment and payment.</p><button className="button button-dark" onClick={()=>setOrder(null)}>Continue shopping <ArrowRight size={15}/></button></section>:<>
        <section className="shop-policy-panel">
          <h2>Store information and policies</h2>
          <p><b>Fulfilment:</b> {store.delivery_instructions} {store.pickup_instructions}</p>
          {store.payment_methods.includes("manual")&&<p><b>Direct payment instructions:</b> {store.payment_instructions}</p>}
          <details><summary>Terms of sale</summary><p>{store.terms_policy}</p></details>
          <details><summary>Privacy notice</summary><p>{store.privacy_policy}</p></details>
          <details><summary>Returns, refunds and cancellations</summary><p>{store.returns_policy}</p></details>
        </section>
        <div className="shop-layout">
          <section className="shop-products">
            <div className="shop-section-head"><div><h2>Available products</h2><p>{products.length} items in this collection</p></div><span>{cartItems.length} in cart</span></div>
            {products.length===0?<div className="shop-empty"><ShoppingBag size={27}/><h3>Products are coming soon</h3><p>This store hasn&apos;t published any products yet.</p></div>:<div className="shop-product-grid">{products.map(product=><article className="shop-product" key={product.id}>{product.image_url?<Image src={product.image_url} alt={product.name} width={640} height={480} unoptimized/>:<div className="shop-product-placeholder"><ShoppingBag size={28}/></div>}<div className="shop-product-body"><h3>{product.name}</h3>{product.description&&<p>{product.description}</p>}<div className="shop-product-buy"><b>{formatMoney(Number(product.price_minor))}</b>{product.stock_quantity===0?<span className="sold-out">Out of stock</span>:<button className="add-to-cart" onClick={()=>changeQty(product.id,1)}>Add +</button>}</div>{cart[product.id]>0&&<div className="quantity-control"><button onClick={()=>changeQty(product.id,-1)} aria-label="Remove one">−</button><span>{cart[product.id]}</span><button onClick={()=>changeQty(product.id,1)} aria-label="Add one">+</button></div>}</div></article>)}</div>}
          </section>
          <aside className="shop-checkout">
            <div className="shop-checkout-head"><h2>Your order</h2><span>{cartItems.reduce((n,p)=>n+p.quantity,0)} items</span></div>
            {cartItems.length===0?<p className="cart-empty">Add products to your cart to start checkout.</p>:<>
              <div className="cart-lines">{cartItems.map(p=><div className="cart-line" key={p.id}><div><b>{p.name}</b><small>{p.quantity} × {formatMoney(Number(p.price_minor))}</small></div><strong>{formatMoney(Number(p.price_minor)*p.quantity)}</strong></div>)}</div>
              <div className="cart-total"><span>Total</span><b>{formatMoney(total)}</b></div>
              <form className="auth-form checkout-form" onSubmit={checkout}>
                <label htmlFor="customer-name">Full name</label><input id="customer-name" value={customerName} onChange={e=>setCustomerName(e.target.value)} minLength={2} maxLength={160} required/>
                <label htmlFor="customer-phone">Phone number</label><input id="customer-phone" type="tel" value={customerPhone} onChange={e=>setCustomerPhone(e.target.value)} minLength={7} maxLength={40} placeholder="+254 7xx xxx xxx" required/>
                <label htmlFor="customer-email">Email <span>optional</span></label><input id="customer-email" type="email" value={customerEmail} onChange={e=>setCustomerEmail(e.target.value)}/>
                {fulfillmentOptions.length>1&&<><label htmlFor="fulfillment-method">How would you like to receive your order?</label><select id="fulfillment-method" value={fulfillmentMethod} onChange={e=>{setFulfillmentMethod(e.target.value as "delivery"|"pickup");setCheckoutKey("");}}><option value="delivery">Delivery</option><option value="pickup">Collection / pickup</option></select></>}
                {fulfillmentMethod==="delivery"?<><label htmlFor="delivery-address">Delivery address</label><textarea id="delivery-address" rows={2} value={address} onChange={e=>setAddress(e.target.value)} minLength={5} maxLength={1000} required/><small className="checkout-note">{store.delivery_instructions}</small></>:<p className="checkout-note"><b>Pickup:</b> {store.pickup_instructions}</p>}
                <label htmlFor="payment-method">Payment method</label><select id="payment-method" value={paymentMethod} onChange={e=>{setPaymentMethod(e.target.value);setCheckoutKey("");}}>{paymentOptions.map(method=><option key={method} value={method}>{method==="cash_on_delivery"?"Cash on delivery":"Pay the store directly"}</option>)}</select>
                {paymentMethod==="manual"&&<p className="checkout-note"><b>Payment instructions:</b> {store.payment_instructions}</p>}
                <label className="checkbox-row"><input type="checkbox" checked={acceptPolicies} onChange={e=>setAcceptPolicies(e.target.checked)} required/> I have read and agree to the store&apos;s terms, privacy and returns policies.</label>
                <button className="button button-dark" disabled={busy||cartItems.length===0||!acceptPolicies}>{busy?"Placing order…":"Place order"} <ArrowRight size={15}/></button>
                {error&&<p className="form-error" role="alert">{error}</p>}
                <small className="checkout-note">No online payment is collected on this checkout. Payment is arranged directly with the store.</small>
              </form>
            </>}
          </aside>
        </div>
      </>}
      <footer className="shop-footer"><Link href="/"><ArrowLeft size={13}/> MobiWave Commerce</Link><span>Secure checkout · Local businesses</span></footer>
    </>:null}
  </main>;
}
