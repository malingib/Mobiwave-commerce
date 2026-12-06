import { describe, expect, it } from "@/lib/test-runtime";
import { evaluateStoreLaunch, isValidKenyanBusinessPhone } from "@/lib/store-launch";

describe("store launch readiness", () => {
  const ready = {
    emailVerified: true,
    contactPhone: "+254712345678",
    businessCategory: "general_retail",
    businessDescription: "We sell quality household products across Kenya.",
    activeProductCount: 1,
    fulfillmentMode: "both",
    deliveryInstructions: "We deliver across Kilifi and Mombasa within two working days.",
    pickupInstructions: "Collect from our Kilifi Town shop during normal business hours.",
    paymentMethods: ["cash_on_delivery", "manual"],
    paymentInstructions: "Pay by M-Pesa to our Till 123456 and share the confirmation.",
    termsPolicy: "Orders are confirmed by the store before fulfilment. Prices are in Kenyan shillings.",
    privacyPolicy: "We use customer contact and order details only to process and support purchases.",
    returnsPolicy: "Contact us within seven days for eligible returns. Custom and perishable items are excluded.",
  };

  it("auto-approves complete low-risk stores", () => {
    expect(evaluateStoreLaunch(ready)).toEqual({ decision: "auto_approve", missing: [], riskFlags: [] });
  });

  it("keeps incomplete stores in draft and returns actionable checklist items", () => {
    const result = evaluateStoreLaunch({
      ...ready, emailVerified: false, contactPhone: null, activeProductCount: 0,
      fulfillmentMode: "delivery", deliveryInstructions: "", paymentMethods: [], termsPolicy: "",
    });
    expect(result.decision).toBe("incomplete");
    expect(result.missing).toContain("Verify the account email address");
    expect(result.missing).toContain("Add a valid Kenyan business phone number");
    expect(result.missing).toContain("Publish at least one product");
    expect(result.missing).toContain("Add delivery coverage, timing and fee information (at least 20 characters)");
    expect(result.missing).toContain("Choose at least one supported payment method");
    expect(result.missing).toContain("Publish terms of sale (at least 30 characters)");
  });

  it("routes regulated and uncategorized businesses to manual review", () => {
    expect(evaluateStoreLaunch({ ...ready, businessCategory: "regulated" })).toMatchObject({
      decision: "manual_review",
      riskFlags: ["regulated_business_category"],
    });
    expect(evaluateStoreLaunch({ ...ready, businessCategory: "other" })).toMatchObject({
      decision: "manual_review",
      riskFlags: ["uncategorized_business_category"],
    });
  });

  it("requires a meaningful business description", () => {
    expect(evaluateStoreLaunch({ ...ready, businessDescription: "Short" })).toMatchObject({
      decision: "incomplete",
      missing: ["Add a business description of at least 30 characters"],
    });
  });

  it("requires fulfillment instructions only for the selected fulfillment modes", () => {
    expect(evaluateStoreLaunch({ ...ready, fulfillmentMode: "pickup", pickupInstructions: "Collect from our Kilifi Town shop during normal business hours.", deliveryInstructions: "" }).decision).toBe("auto_approve");
    expect(evaluateStoreLaunch({ ...ready, fulfillmentMode: "delivery", deliveryInstructions: "" }).decision).toBe("incomplete");
  });

  it("requires manual payment instructions when direct payment is offered", () => {
    expect(evaluateStoreLaunch({ ...ready, paymentMethods: ["manual"], paymentInstructions: "" })).toMatchObject({
      decision: "incomplete",
      missing: ["Add clear instructions for customers paying the store directly (at least 20 characters)"],
    });
  });

  it("requires terms, privacy and returns policies", () => {
    expect(evaluateStoreLaunch({ ...ready, privacyPolicy: "" }).missing).toContain("Publish a customer privacy notice (at least 30 characters)");
    expect(evaluateStoreLaunch({ ...ready, returnsPolicy: "" }).missing).toContain("Publish a returns, refunds or cancellation policy (at least 30 characters)");
  });

  it("accepts common Kenyan phone formats and rejects malformed numbers", () => {
    for (const phone of ["+254712345678", "254712345678", "0712345678", "0712 345 678"]) {
      expect(isValidKenyanBusinessPhone(phone)).toBe(true);
    }
    for (const phone of ["+2547123", "12345678", "+254812345678", "not a phone"]) {
      expect(isValidKenyanBusinessPhone(phone)).toBe(false);
    }
  });
});
