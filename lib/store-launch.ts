export const STORE_BUSINESS_CATEGORIES = [
  "general_retail",
  "food_beverage",
  "beauty",
  "fashion",
  "electronics",
  "home_living",
  "services",
  "digital_goods",
  "regulated",
  "other",
] as const;

export type StoreBusinessCategory = typeof STORE_BUSINESS_CATEGORIES[number];
export type StoreFulfillmentMode = "delivery" | "pickup" | "both";
export type StorePaymentMethod = "cash_on_delivery" | "manual";

export type StoreLaunchInput = {
  emailVerified: boolean;
  contactPhone: string | null;
  businessCategory: string;
  businessDescription: string;
  activeProductCount: number;
  fulfillmentMode: string;
  deliveryInstructions: string;
  pickupInstructions: string;
  paymentMethods: string[];
  paymentInstructions: string;
  termsPolicy: string;
  privacyPolicy: string;
  returnsPolicy: string;
};

export type StoreLaunchDecision =
  | { decision: "incomplete"; missing: string[]; riskFlags: string[] }
  | { decision: "manual_review"; missing: []; riskFlags: string[] }
  | { decision: "auto_approve"; missing: []; riskFlags: [] };

export function isValidKenyanBusinessPhone(value: string | null) {
  if (!value) return false;
  const normalized = value.replace(/[\\s()-]/g, "");
  return /^(?:\\+254|254|0)?[17]\\d{8}$/.test(normalized);
}

export function evaluateStoreLaunch(input: StoreLaunchInput): StoreLaunchDecision {
  const missing: string[] = [];
  if (!input.emailVerified) missing.push("Verify the account email address");
  if (!isValidKenyanBusinessPhone(input.contactPhone)) missing.push("Add a valid Kenyan business phone number");
  if (input.businessDescription.trim().length < 30) missing.push("Add a business description of at least 30 characters");
  if (!Number.isInteger(input.activeProductCount) || input.activeProductCount < 1) missing.push("Publish at least one product");

  if (!["delivery", "pickup", "both"].includes(input.fulfillmentMode)) {
    missing.push("Choose whether you offer delivery, pickup or both");
  } else {
    if ((input.fulfillmentMode === "delivery" || input.fulfillmentMode === "both") && input.deliveryInstructions.trim().length < 20) {
      missing.push("Add delivery coverage, timing and fee information (at least 20 characters)");
    }
    if ((input.fulfillmentMode === "pickup" || input.fulfillmentMode === "both") && input.pickupInstructions.trim().length < 20) {
      missing.push("Add pickup location and collection instructions (at least 20 characters)");
    }
  }

  const allowedPaymentMethods = ["cash_on_delivery", "manual"];
  const paymentMethods = Array.isArray(input.paymentMethods)
    ? [...new Set(input.paymentMethods.filter(method => allowedPaymentMethods.includes(method)))]
    : [];
  if (paymentMethods.length === 0 || paymentMethods.length !== input.paymentMethods.length) {
    missing.push("Choose at least one supported payment method");
  }
  if (paymentMethods.includes("manual") && input.paymentInstructions.trim().length < 20) {
    missing.push("Add clear instructions for customers paying the store directly (at least 20 characters)");
  }

  if (input.termsPolicy.trim().length < 30) missing.push("Publish terms of sale (at least 30 characters)");
  if (input.privacyPolicy.trim().length < 30) missing.push("Publish a customer privacy notice (at least 30 characters)");
  if (input.returnsPolicy.trim().length < 30) missing.push("Publish a returns, refunds or cancellation policy (at least 30 characters)");

  const category = STORE_BUSINESS_CATEGORIES.includes(input.businessCategory as StoreBusinessCategory)
    ? input.businessCategory
    : "other";
  const riskFlags = category === "regulated"
    ? ["regulated_business_category"]
    : category === "other"
      ? ["uncategorized_business_category"]
      : [];

  if (missing.length) return { decision: "incomplete", missing, riskFlags };
  if (riskFlags.length) return { decision: "manual_review", missing: [], riskFlags };
  return { decision: "auto_approve", missing: [], riskFlags: [] };
}
