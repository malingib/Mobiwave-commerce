import { describe, expect, it } from "@/lib/test-runtime";
import { validateCheckoutContact } from "@/lib/checkout-input";

const valid = {
  customerName: "Amina Otieno",
  customerPhone: "+254 712 345 678",
  customerEmail: "amina@example.co.ke",
  address: "Kilifi Town, near the main market",
  note: "Please call on arrival",
};

describe("public checkout contact validation", () => {
  it("accepts valid Kenyan customer contact details", () => {
    expect(validateCheckoutContact(valid)).toBeNull();
  });

  it("allows email to be omitted", () => {
    expect(validateCheckoutContact({ ...valid, customerEmail: null })).toBeNull();
  });

  it("rejects malformed or oversized email addresses", () => {
    for (const customerEmail of ["not-an-email", "a@b", "has space@example.com", "a".repeat(65) + "@example.com", "a".repeat(245) + "@example.com"]) {
      expect(validateCheckoutContact({ ...valid, customerEmail })).not.toBeNull();
    }
  });

  it("rejects phone numbers containing letters or too few digits", () => {
    expect(validateCheckoutContact({ ...valid, customerPhone: "0712abc678" })).not.toBeNull();
    expect(validateCheckoutContact({ ...valid, customerPhone: "123456" })).not.toBeNull();
  });

  it("rejects overlong notes and control characters instead of silently truncating", () => {
    expect(validateCheckoutContact({ ...valid, note: "x".repeat(1001) })).not.toBeNull();
    expect(validateCheckoutContact({ ...valid, note: "hello\\nworld" })).not.toBeNull();
    expect(validateCheckoutContact({ ...valid, customerName: "Amina\\u0000Otieno" })).not.toBeNull();
  });

  it("rejects overlong addresses", () => {
    expect(validateCheckoutContact({ ...valid, address: "x".repeat(1001) })).not.toBeNull();
  });
});
