"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { siteConfig } from "@/lib/config/site";

// Third-party tags can read the page and its address, so they stay off the staff panel (customer details), the
// payment hand-off, and order tracking (the guest's secret code arrives in the URL fragment).
const EXCLUDED = ["/admin", "/pay", "/track"];

export function GoogleTagManager() {
  const pathname = usePathname();
  const excluded = EXCLUDED.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  if (process.env.NODE_ENV !== "production" || excluded) return null;

  const id = siteConfig.gtmId;
  return (
    <>
      <Script id="google-tag-manager">
        {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');`}
      </Script>
      <noscript>
        <iframe src={`https://www.googletagmanager.com/ns.html?id=${id}`} title="Google Tag Manager" height="0" width="0" style={{ display: "none", visibility: "hidden" }} />
      </noscript>
    </>
  );
}
