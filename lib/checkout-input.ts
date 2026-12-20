export type CheckoutContact = {
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  address: string;
  note: string | null;
};

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/;

export function validateCheckoutContact(input: CheckoutContact): string | null {
  if (input.customerName.length < 2 || input.customerName.length > 160 || CONTROL_CHARACTERS.test(input.customerName)) {
    return "Enter a valid customer name.";
  }
  if (input.customerPhone.length < 7 || input.customerPhone.length > 40 || !/^[+0-9().\s-]+$/.test(input.customerPhone) || input.customerPhone.replace(/\D/g, "").length < 7) {
    return "Enter a valid customer phone number.";
  }
  if (input.customerEmail !== null) {
    if (input.customerEmail.length > 254 || CONTROL_CHARACTERS.test(input.customerEmail) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.customerEmail) ||
        input.customerEmail.split("@")[0].length > 64) {
      return "Enter a valid email address or leave the email field empty.";
    }
  }
  if (input.address.length > 1000 || CONTROL_CHARACTERS.test(input.address)) {
    return "The delivery address is too long or contains unsupported characters.";
  }
  if (input.note !== null && (input.note.length > 1000 || CONTROL_CHARACTERS.test(input.note))) {
    return "The order note must be 1,000 characters or fewer and contain no control characters.";
  }
  return null;
}
