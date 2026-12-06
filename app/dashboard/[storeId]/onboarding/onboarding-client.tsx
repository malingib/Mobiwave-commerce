"use client";

import Link from "next/link";
import StoreSidebar from "../store-sidebar";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Store } from "lucide-react";

type Onboarding = {
  name: string;
  slug: string;
  contact_email: string | null;
  contact_phone: string | null;
  business_category: string;
  business_description: string;
  website_url: string | null;
  launch_status: string;
  risk_flags: string[];
  review_note: string | null;
  active_product_count: number;
  fulfillment_mode: "delivery" | "pickup" | "both";
  delivery_instructions: string;
  pickup_instructions: string;
  payment_methods: string[];
  payment_instructions: string;
  terms_policy: string;
  privacy_policy: string;
  returns_policy: string;
};

const categories = [
  ["general_retail","General retail"],["food_beverage","Food and beverage"],["beauty","Beauty and personal care"],
  ["fashion","Fashion"],["electronics","Electronics"],["home_living","Home and living"],
  ["services","Services"],["digital_goods","Digital goods"],["regulated","Regulated products or services"],["other","Other / not listed"],
];

export default function OnboardingClient({ storeId, userName }: { storeId: string; userName: string }) {
  const [data,setData] = useState<Onboarding|null>(null);
  const [emailVerified,setEmailVerified] = useState(false);
  const [canEdit,setCanEdit] = useState(false);
  const [category,setCategory] = useState("general_retail");
  const [description,setDescription] = useState("");
  const [phone,setPhone] = useState("");
  const [website,setWebsite] = useState("");
  const [fulfillmentMode,setFulfillmentMode] = useState<"delivery"|"pickup"|"both">("delivery");
  const [deliveryInstructions,setDeliveryInstructions] = useState("");
  const [pickupInstructions,setPickupInstructions] = useState("");
  const [paymentMethods,setPaymentMethods] = useState<string[]>(["cash_on_delivery"]);
  const [paymentInstructions,setPaymentInstructions] = useState("");
  const [termsPolicy,setTermsPolicy] = useState("");
  const [privacyPolicy,setPrivacyPolicy] = useState("");
  const [returnsPolicy,setReturnsPolicy] = useState("");
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState("");
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [missing,setMissing] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const response=await fetch(`/api/stores/${storeId}/onboarding`,{cache:"no-store"});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||"Could not load onboarding details");
      const row=result.onboarding as Onboarding;
      setData(row);setEmailVerified(result.email_verified===true);setCanEdit(result.role==="owner");
      setCategory(row.business_category||"general_retail");
      setDescription(row.business_description||"");
      setPhone(row.contact_phone||"");
      setWebsite(row.website_url||"");
      setFulfillmentMode(row.fulfillment_mode||"delivery");
      setDeliveryInstructions(row.delivery_instructions||"");
      setPickupInstructions(row.pickup_instructions||"");
      setPaymentMethods(row.payment_methods||["cash_on_delivery"]);
      setPaymentInstructions(row.payment_instructions||"");
      setTermsPolicy(row.terms_policy||"");
      setPrivacyPolicy(row.privacy_policy||"");
      setReturnsPolicy(row.returns_policy||"");
    } catch(e) {setError(e instanceof Error?e.message:"Could not load onboarding details");}
    finally {setLoading(false);}
  }, [storeId]);
  useEffect(()=>{void load();},[load]);

  function togglePayment(method:string,checked:boolean) {
    setPaymentMethods(current=>checked?[...new Set([...current,method])]:current.filter(value=>value!==method));
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy("save");setError("");setNotice("");setMissing([]);
    try {
      const response=await fetch(`/api/stores/${storeId}/onboarding`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({
        businessCategory:category,businessDescription:description,contactPhone:phone,websiteUrl:website,
        fulfillmentMode,deliveryInstructions,pickupInstructions,paymentMethods,paymentInstructions,
        termsPolicy,privacyPolicy,returnsPolicy,
      })});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||"Could not save details");
      setNotice(result.message||"Business details saved.");await load();
    } catch(e) {setError(e instanceof Error?e.message:"Could not save details");}
    finally {setBusy("");}
  }

  async function submitLaunch() {
    setBusy("launch");setError("");setNotice("");setMissing([]);
    try {
      const response=await fetch(`/api/stores/${storeId}/launch`,{method:"POST"});
      const result=await response.json();
      if(response.status===409&&Array.isArray(result.missing)){setMissing(result.missing);setError(result.message||"Complete the remaining setup steps.");return;}
      if(!response.ok&&response.status!==202) throw new Error(result.error||result.message||"Could not submit store");
      setNotice(result.message||"Launch request submitted.");await load();
    } catch(e) {setError(e instanceof Error?e.message:"Could not submit store");}
    finally {setBusy("");}
  }

  const locked=data?.launch_status==="pending_review"||data?.launch_status==="auto_approved"||data?.launch_status==="approved";
  const editable=canEdit&&!locked;
  return <main className="dashboard-shell">
    <StoreSidebar storeId={storeId} userName={userName} active="onboarding" />
    <section className="dashboard-main">
      <header className="dashboard-topbar"><div><span className="eyebrow">MERCHANT ONBOARDING</span><h1>Prepare your store</h1></div><span className="free-pill">{data?.launch_status?.replaceAll("_"," ").toUpperCase()||"SETUP"}</span></header>
      <div className="dashboard-content">
        <Link className="back-link" href="/dashboard"><ArrowLeft size={15}/> Back to stores</Link>
        {error&&<p className="form-error dashboard-error" role="alert">{error}</p>}
        {notice&&<p className="success-message dashboard-notice" role="status">{notice}</p>}
        {loading?<p className="empty-state">Loading your setup…</p>:data&&<>
          <section className="workspace-panel">
            <div className="panel-heading"><div><h3>{data.name}</h3><p>{data.slug}.shop.mobiwave.co.ke · Store remains private until launch approval.</p></div><Store size={20}/></div>
            <form className="auth-form store-form" onSubmit={save}>
              <h3>Business profile</h3>
              <label htmlFor="business-category">Business category</label>
              <select id="business-category" value={category} onChange={e=>setCategory(e.target.value)} disabled={!editable}>
                {categories.map(([value,label])=><option key={value} value={value}>{label}</option>)}
              </select>
              <label htmlFor="business-description">What does your business sell or provide?</label>
              <textarea id="business-description" value={description} onChange={e=>setDescription(e.target.value)} minLength={30} maxLength={2000} rows={4} placeholder="Describe your products or services, who you serve and where you operate." disabled={!editable} required/>
              <label htmlFor="business-phone">Business phone</label>
              <input id="business-phone" type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+254 7xx xxx xxx" disabled={!editable} required/>
              <label htmlFor="business-website">Website <span>optional</span></label>
              <input id="business-website" type="url" value={website} onChange={e=>setWebsite(e.target.value)} placeholder="https://example.com" disabled={!editable}/>
              <p className="billing-note">Account email: {data.contact_email||"Not set"} · {emailVerified?"Verified":"Email verification required before launch"}</p>

              <h3>Delivery and collection</h3>
              <label htmlFor="fulfillment-mode">How will customers receive orders?</label>
              <select id="fulfillment-mode" value={fulfillmentMode} onChange={e=>setFulfillmentMode(e.target.value as typeof fulfillmentMode)} disabled={!editable}>
                <option value="delivery">Delivery only</option><option value="pickup">Collection / pickup only</option><option value="both">Delivery and pickup</option>
              </select>
              {(fulfillmentMode==="delivery"||fulfillmentMode==="both")&&<>
                <label htmlFor="delivery-instructions">Delivery coverage, timing and fees</label>
                <textarea id="delivery-instructions" rows={3} maxLength={1000} minLength={20} value={deliveryInstructions} onChange={e=>setDeliveryInstructions(e.target.value)} placeholder="Areas served, expected delivery times and how delivery fees are calculated." disabled={!editable} required/>
              </>}
              {(fulfillmentMode==="pickup"||fulfillmentMode==="both")&&<>
                <label htmlFor="pickup-instructions">Pickup location and collection instructions</label>
                <textarea id="pickup-instructions" rows={3} maxLength={1000} minLength={20} value={pickupInstructions} onChange={e=>setPickupInstructions(e.target.value)} placeholder="Collection address, opening hours and what customers should bring." disabled={!editable} required/>
              </>}

              <h3>Payment methods</h3>
              <p className="billing-note">Select the payment methods your store can actually accept. M-Pesa STK and online card checkout are not advertised here unless enabled in a future verified checkout flow.</p>
              <label className="checkbox-row"><input type="checkbox" checked={paymentMethods.includes("cash_on_delivery")} onChange={e=>togglePayment("cash_on_delivery",e.target.checked)} disabled={!editable}/> Cash on delivery</label>
              <label className="checkbox-row"><input type="checkbox" checked={paymentMethods.includes("manual")} onChange={e=>togglePayment("manual",e.target.checked)} disabled={!editable}/> Pay the store directly (for example, M-Pesa Till / Paybill)</label>
              {paymentMethods.includes("manual")&&<>
                <label htmlFor="payment-instructions">Direct payment instructions</label>
                <textarea id="payment-instructions" rows={3} maxLength={1000} minLength={20} value={paymentInstructions} onChange={e=>setPaymentInstructions(e.target.value)} placeholder="Provide the till/paybill number, account reference and when customers should pay." disabled={!editable} required/>
              </>}

              <h3>Store policies</h3>
              <p className="billing-note">These notices are displayed to customers before they place an order. Do not include private customer information.</p>
              <label htmlFor="terms-policy">Terms of sale</label>
              <textarea id="terms-policy" rows={4} maxLength={10000} minLength={30} value={termsPolicy} onChange={e=>setTermsPolicy(e.target.value)} placeholder="Order acceptance, pricing, cancellations and fulfilment terms." disabled={!editable} required/>
              <label htmlFor="privacy-policy">Customer privacy notice</label>
              <textarea id="privacy-policy" rows={4} maxLength={10000} minLength={30} value={privacyPolicy} onChange={e=>setPrivacyPolicy(e.target.value)} placeholder="What customer information you collect, why you use it and how customers can contact you." disabled={!editable} required/>
              <label htmlFor="returns-policy">Returns, refunds and cancellations</label>
              <textarea id="returns-policy" rows={4} maxLength={10000} minLength={30} value={returnsPolicy} onChange={e=>setReturnsPolicy(e.target.value)} placeholder="Eligibility, timelines and how customers request a return or refund." disabled={!editable} required/>

              {editable&&<button className="button button-dark" disabled={busy==="save"}>{busy==="save"?"Saving…":"Save all setup details"}</button>}
            </form>
          </section>
          <section className="workspace-panel">
            <div className="panel-heading"><div><h3>Launch requirements</h3><p>All mandatory checks must pass before the storefront becomes public.</p></div><CheckCircle2 size={20}/></div>
            <ul className="launch-checklist">
              <li>{emailVerified?"✓":"○"} Verified account email</li>
              <li>{phone?"✓":"○"} Valid Kenyan business phone (server-validated)</li>
              <li>{description.trim().length>=30?"✓":"○"} Business description</li>
              <li>{Number(data.active_product_count)>0?"✓":"○"} At least one published product</li>
              <li>{(fulfillmentMode==="pickup"?pickupInstructions.length>=20:fulfillmentMode==="delivery"?deliveryInstructions.length>=20:deliveryInstructions.length>=20&&pickupInstructions.length>=20)?"✓":"○"} Delivery / pickup instructions</li>
              <li>{paymentMethods.length>0&&(!paymentMethods.includes("manual")||paymentInstructions.trim().length>=20)?"✓":"○"} Payment methods and instructions</li>
              <li>{termsPolicy.trim().length>=30?"✓":"○"} Terms of sale</li>
              <li>{privacyPolicy.trim().length>=30?"✓":"○"} Customer privacy notice</li>
              <li>{returnsPolicy.trim().length>=30?"✓":"○"} Returns and refunds policy</li>
            </ul>
            {missing.length>0&&<div className="form-error"><b>Still required</b><ul>{missing.map(item=><li key={item}>{item}</li>)}</ul></div>}
            {data.launch_status==="pending_review"&&<p className="billing-note">Your store is awaiting platform review. It will remain private until approved.</p>}
            {!canEdit&&<p className="billing-note">Only the store owner can edit onboarding details or submit this store for launch.</p>}
            {data.launch_status==="rejected"&&<p className="form-error">Review note: {data.review_note||"Please contact MobiWave support."} Save updated details and resubmit when ready.</p>}
            {(data.launch_status==="auto_approved"||data.launch_status==="approved")&&<p className="success-message">Your store is live.</p>}
            {editable&&<div className="form-actions"><Link className="button button-light" href={`/dashboard/${storeId}/products`}>Manage products</Link><button className="button button-dark" disabled={busy==="launch"} onClick={()=>void submitLaunch()}>{busy==="launch"?"Checking…":"Submit for launch"}</button></div>}
          </section>
        </>}
        <footer className="dashboard-footer">MobiWave Commerce · Stores stay private until launch checks pass.</footer>
      </div>
    </section>
  </main>;
}
