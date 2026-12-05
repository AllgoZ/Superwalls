# Google Tag Manager, Analytics and Search Console: setup and use

Google renames menus from time to time; if a label differs slightly, look for the nearest match.

## What each one does

| Tool | Answers | Where |
|---|---|---|
| **Tag Manager** (GTM) | "Which tracking scripts run on my site, and when?" A control panel; it stores no reports | tagmanager.google.com |
| **Analytics** (GA4) | "What do visitors do after they arrive, and what do they buy?" | analytics.google.com |
| **Search Console** | "How do people find me on Google, and can Google read my pages?" | search.google.com/search-console |

Flow: shop → GTM (already installed, `GTM-N9769SMB`) → GA4. Search Console reads Google's own search data and needs no tag.

Use one Google account that belongs to the business for all three, with two-step verification on.

**State on 2026-12-03:** the GA4 property and web stream exist (Step 1). If GA4 shows "Data collection isn't active", finish Step 2 and publish: the shop already loads Tag Manager, so do **not** paste Google's `gtag.js` snippet into the site. The warning can take a day or more to clear.

If nothing shows up while testing, an ad blocker or network filter may be blocking Google's tag and analytics domains: test on mobile data.

## Step 1: create Google Analytics

1. Analytics → Admin → Create → Property. Name `SuperWalls`, time zone India, currency INR.
2. Add a **Web** data stream for `https://www.superwalls.in`.
3. Keep **Enhanced measurement** on, including page changes based on browser history events (the shop changes pages without reloading).
4. Copy the **Measurement ID** (`G-XXXXXXXXXX`).

## Step 2: connect it in Tag Manager

**Tag 1, base tag**

1. Tags → New → **Google tag**. Tag ID: your `G-…` ID.
2. Trigger: **Initialization - All Pages**. Save as `GA4 - base`.

**Tag 2, shop events**

1. Tags → New → **Google Analytics: GA4 Event**.
2. Measurement ID: the same `G-…`. Event name: `{{Event}}`.
3. More settings → Ecommerce → tick **Send Ecommerce data**, source **Data Layer**.
4. Trigger → New → **Custom Event**. Event name, with **Use regex matching** ticked:
   `view_item|add_to_cart|remove_from_cart|view_cart|begin_checkout|add_shipping_info|add_payment_info|purchase`
5. Save as `GA4 - shop events`.

**Test, then publish**

1. Click **Preview**, enter `https://www.superwalls.in`.
2. Open a product, add to cart, go to checkout. Each action should appear on the left, with both tags "fired".
3. In GA4 → Reports → Realtime, the same events should appear within a minute or so.
4. Click **Submit** → Publish. Nothing is live until you do. Every publish is a version you can roll back to.

## Step 3: set up GA4 properly

- **Unwanted referrals:** Data stream → Configure tag settings → List unwanted referrals → add `razorpay.com`, so payments do not show as a traffic source.
- **Data retention:** Admin → Data collection and modification → Data retention → 14 months.
- **Key event:** check that `purchase` is listed as a key event.

## Step 4: Search Console

1. Add property → **Domain** → `superwalls.in`.
2. Google shows a TXT record (`google-site-verification=…`).
3. Cloudflare → your domain → DNS → Add record: type **TXT**, name `@`, content = that value.
4. Back in Search Console → **Verify**. It can take minutes, occasionally a day or two. Leave the record in place.

Use the DNS method. The "Tag Manager" verification option may fail here because the shop adds the tag with JavaScript.

**Then (the blog and sitemap are live)**

1. Sitemaps → submit `https://www.superwalls.in/sitemap.xml`.
2. URL inspection → paste the home page → **Request indexing**. Repeat for `/blog` and a few posts each day (there is a daily limit).

## Step 5: link Analytics and Search Console

GA4 → Admin → Product links → **Search Console links** → Link → choose the property and the web stream. Then Reports → Library → publish the Search Console collection. You need to be a verified owner in Search Console and an editor in GA4.

## How to use them

**Search Console, weekly (10 minutes)**

| Look at | What it tells you |
|---|---|
| Performance → Queries | What people typed. Watch `superwalls` and `super walls` |
| Performance → Pages | Which pages get clicks |
| High impressions, low clicks | The title or description needs improving |
| Position 5–20 | Improve that post; it is close |
| Indexing → Pages | Pages Google skipped, and why |
| Core Web Vitals | Speed problems on phones (appears once there is enough traffic) |

**GA4, weekly**

| Look at | What it tells you |
|---|---|
| Realtime | Whether tracking works now |
| Acquisition → Traffic acquisition | Google, Instagram, WhatsApp or direct |
| Engagement → Pages and screens | Most-read pages and posts |
| Monetisation → Ecommerce purchases | Products viewed, added and bought |
| Explore → Funnel exploration | Where buyers drop: `view_item` → `add_to_cart` → `begin_checkout` → `purchase` |

The admin panel remains the true sales figure; Analytics misses people who block tags or do not return after paying.

**Label the links you share**, or WhatsApp visits look like "direct":

`https://www.superwalls.in/?utm_source=whatsapp&utm_medium=message&utm_campaign=pongal`

Use `utm_source=instagram&utm_medium=social` for Instagram, and keep spellings consistent.

## Beyond these three, for the brand

1. **Same name everywhere:** create Instagram, Facebook and YouTube accounts as "SuperWalls", link each to the site, and add the links in the admin panel's footer settings. The site then lists them in its brand markup automatically.
2. **Google Business Profile**, if you have an address or service area you are willing to verify.
3. **Google Merchant Center** free product listings. Needs real shipping, return, privacy and contact pages, and correct prices.
4. **Mentions from other sites:** local press, home-care creators, marketplace listings.

Indexing takes days to weeks. Nothing here guarantees a ranking.

## Fix before asking Google to look

- Check product prices (the Super Sponge was Rs 1 for a while).
- Publish real Privacy, Terms, Shipping and Refund pages (admin → Pages). Privacy and Terms still say it is a demo with no real payments.
- Mention analytics and cookies in the Privacy page.
