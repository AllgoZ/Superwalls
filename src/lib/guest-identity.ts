/**
 * Guest checkout collects no email: the mobile number is the customer's identity. The orders table (and the coupon
 * "uses per customer" rule) still key on an email column, so a guest without one gets a stable, undeliverable
 * address derived from the mobile number. `.invalid` is reserved (RFC 2606), so nothing can ever be sent to it.
 */
const GUEST_EMAIL_DOMAIN = "guest.invalid";

/** Shown (and stored) when a customer gives no name. */
export const FALLBACK_CUSTOMER_NAME = "Customer";

export function guestEmailFor(mobile: string): string {
  return `${mobile.replace(/\D/g, "")}@${GUEST_EMAIL_DOMAIN}`;
}

export function isPlaceholderEmail(email: string | null | undefined): boolean {
  return Boolean(email) && email!.toLowerCase().endsWith(`@${GUEST_EMAIL_DOMAIN}`);
}
