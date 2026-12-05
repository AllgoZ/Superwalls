# TASK: Integrate Meta WhatsApp Cloud API with SuperWalls E-commerce Website

You are working on the existing SuperWalls e-commerce project.

Implement a production-ready WhatsApp notification integration using Meta WhatsApp Cloud API.

## 1. Existing technology stack
- Next.js
- Supabase
- Vercel
- Existing custom CMS/admin panel
- Existing checkout and order management system
- DTDC shipping integration

IMPORTANT:
First inspect the existing codebase, database schema, order creation flow, payment flow, admin order management and DTDC integration.

Do not assume table names, column names, order statuses or existing API routes.

Do not break existing checkout, Razorpay, Supabase or shipping functionality.

## 2. Environment variables

Use these server-side environment variables:

WHATSAPP_ACCESS_TOKEN
WHATSAPP_PHONE_NUMBER_ID
WHATSAPP_BUSINESS_ACCOUNT_ID
WHATSAPP_API_VERSION

Never expose credentials to the frontend.

Never hardcode access tokens.

## 3. Meta WhatsApp Cloud API integration

Implement a reusable server-side WhatsApp service.

Endpoint:

POST https://graph.facebook.com/{WHATSAPP_API_VERSION}/{WHATSAPP_PHONE_NUMBER_ID}/messages

Headers:
Authorization: Bearer WHATSAPP_ACCESS_TOKEN
Content-Type: application/json

Support approved WhatsApp template messages.

Implement reusable functions for:
- Sending template messages
- Validating recipient phone numbers
- Mapping template variables
- Handling Meta API errors
- Capturing Meta message IDs
- Recording sending results

Use international phone number formatting. For Indian mobile numbers, ensure the country code 91 is included exactly once.

## 4. Order notification automation

Connect notifications to actual successful order events.

Implement these notifications:

A. ORDER CONFIRMED
Trigger: Order successfully created and the applicable payment condition is satisfied.

B. ORDER SHIPPED
Trigger: DTDC shipment is successfully created and a valid tracking number is available.

C. OUT FOR DELIVERY
Trigger: DTDC tracking status reports that the shipment is out for delivery.

D. ORDER DELIVERED
Trigger: DTDC confirms successful delivery.

E. ORDER CANCELLED
Trigger: An order is cancelled in the admin panel or through the existing cancellation workflow.

Do not send duplicate messages when an event is retried.

Do not send order confirmation merely because an unpaid checkout record was created.

Respect WhatsApp opt-in and applicable messaging policies.

## 5. Template configuration

Inspect the actual approved template names and their approved language codes.

Do not invent template names or assume variable positions.

Create a configurable template mapping for:
- Order confirmed
- Order shipped
- Out for delivery
- Order delivered
- Order cancelled

Map the correct dynamic values such as:
- Customer name
- Order number
- Order amount
- Product details, where required
- DTDC tracking number
- Tracking URL

Match the exact approved template body and parameter order in Meta.

## 6. Supabase message logs

Create a suitable WhatsApp message log table or extend the existing notification architecture.

Store:
- Order ID
- Customer phone number
- Notification type
- Template name
- Meta message ID
- Sending status
- Error message
- Attempt count
- Created timestamp
- Last updated timestamp

Implement appropriate uniqueness constraints or idempotency controls to prevent duplicate messages for the same order event.

Do not store access tokens in Supabase.

## 7. DTDC integration

Inspect the existing DTDC API integration.

Reuse the existing tracking and shipment creation mechanisms.

Do not create a second independent DTDC integration.

Map DTDC status updates to WhatsApp notification events using reliable status normalization and duplicate prevention.

If DTDC does not provide automatic webhook notifications, implement a secure scheduled tracking synchronization mechanism.

## 8. Webhooks

Prepare a secure Meta WhatsApp webhook endpoint.

Support:
- GET webhook verification
- POST webhook event handling
- Message sent/delivered/read/failed status updates
- Signature verification where applicable
- Safe handling of duplicate webhook events

Do not configure the Meta callback URL until the endpoint is deployed and tested.

## 9. Admin panel

Add WhatsApp notification visibility to the existing order management interface.

Display:
- Notification type
- Message status
- Sent timestamp
- Failure reason
- Meta message ID

Allow authorized admins to retry failed notifications safely.

Do not add unnecessary admin features or redesign the existing CMS.

## 10. Reliability and security

Implement:
- Server-side validation
- Secure credential handling
- Retry with exponential backoff for transient errors
- Idempotency
- Structured logging
- Appropriate rate limiting
- Error handling
- Safe handling of concurrent order events

Do not automatically retry permanent template or permission errors indefinitely.

## 11. Testing

Create a test procedure covering:
1. Test order confirmation.
2. Test shipment notification.
3. Test out-for-delivery notification.
4. Test delivered notification.
5. Test cancelled order notification.
6. Invalid phone number.
7. Missing WhatsApp opt-in.
8. Failed Meta API request.
9. Duplicate event.
10. Webhook delivery status update.

Initially use controlled test orders and approved templates.

## 12. Implementation requirements

Before changing code:
- Inspect the existing project architecture.
- Identify actual order and payment lifecycle.
- Identify actual DTDC tracking mechanism.
- Identify existing database tables.
- Identify existing notification functionality.

Then implement the integration following existing project conventions.

Create any necessary Supabase migrations.

Do not modify production database records unnecessarily.

Do not deploy without explaining the changes and required migration steps.

At completion, provide:
1. Files created or modified.
2. Database migrations required.
3. Environment variables required.
4. Webhook configuration instructions.
5. Exact testing procedure.
6. Any unresolved integration dependencies.

The goal is a reliable end-to-end WhatsApp order notification system for SuperWalls, integrated with the existing website and DTDC shipping workflow.