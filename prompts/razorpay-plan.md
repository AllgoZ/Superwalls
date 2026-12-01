# Razorpay integration plan

**Date:** 2026-11-30 · **Scope:** connect Razorpay to the existing checkout. No change to the checkout UI, the database, the admin panel or any other feature.

## Approach

Razorpay **Standard Checkout** (Orders API + `checkout.js` + signature verification + webhooks), plugged into the existing `PaymentGateway` seam. The app already redirects the browser to whatever URL the gateway adapter returns, so Razorpay gets its own small page, `/pay/razorpay`, and the checkout, retry and return screens stay as they are.

```
Pay button ─▶ POST /api/checkout ─▶ our order + stock hold ─▶ Razorpay order (server, secret key)
   ─▶ /pay/razorpay opens Razorpay checkout ─▶ signed result ─▶ POST /api/payments/verify ─▶ finalize_payment
   Razorpay ─▶ POST /api/payments/webhook/razorpay (signed) ─▶ finalize_payment   (independent of the browser)
   ─▶ /checkout/return shows what the server recorded
```

## Changes

| File | Change |
|---|---|
| `src/lib/server/payments/razorpay.ts` | new adapter: create order (auto capture), verify checkout signature, fetch/capture payment, verify webhook over the raw body |
| `src/lib/server/payments/index.ts` | register the adapter |
| `src/lib/checkout/contract.ts` | add the request/response shape of the pay-page session call |
| `src/app/api/payments/razorpay/session/route.ts` | new: public key id and amount for the pay page; contact prefill only for the proven order owner |
| `src/app/pay/razorpay/page.tsx`, `src/components/checkout/razorpay-pay.tsx` | new pay page |
| `.env.local` | `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_WEBHOOK_SECRET` (git-ignored) |
| `.env.example`, `README.md`, `Architecture.md`, `handover.md` | documentation |

No migration, no new dependency. Supabase is already connected (`SUPABASE_DB_URL`, publishable key); it is only verified.

## Safety rules

- The key secret and webhook secret are server-only. Only the key **id** reaches the browser (Razorpay requires it).
- An order is marked paid only by `finalize_payment`, from a signature-verified event whose amount matches ours.
- In production the adapter is refused unless the key id is `rzp_live_` **and** the webhook secret is set. Test keys would let anyone "pay" with test cards; without webhooks a customer who closes the tab after paying would never be recorded.
- Refunds stay unbuilt (`refundPayment` throws); issue them from the Razorpay dashboard.

## Verification

1. `typecheck`, `lint`, `build`.
2. `db:migrate`, `db:verify`, then `api:verify` on the sandbox gateway (regression).
3. With Razorpay test keys: real order creation, forged and genuine signatures, webhook handling.
4. A real browser payment on Razorpay's test checkout (success path).
5. Production build refuses test keys.

## Go-live checklist (owner)

1. Complete Razorpay account activation and website verification (needs real Privacy, Terms, Shipping and Refund pages, and contact details).
2. Set in the **hosting** environment: live `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PAYMENT_PROVIDER=razorpay`, `NEXT_PUBLIC_SITE_URL`, plus the Supabase variables.
3. Razorpay dashboard (live mode) → Webhooks: `https://<domain>/api/payments/webhook/razorpay`, events `payment.captured`, `payment.failed`, `order.paid`, same secret.
4. Make one small real payment, check it shows as paid in `/admin`, then refund it from the dashboard.
