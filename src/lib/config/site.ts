export const siteConfig = {
  name: "SuperWalls",
  tagline: "Cleaner Homes, Happy Life",
  description:
    "SuperWalls kitchen wall protection film and Super Sponge wall erasers. Order online with secure payment, no account needed.",
  // The one public address search engines should index (the bare domain redirects here).
  url: "https://www.superwalls.in",
  version: process.env.NEXT_PUBLIC_APP_VERSION ?? "0.1.0",
  // Public by design: it is visible in the page source of every shop page.
  gtmId: "GTM-N9769SMB",
} as const;
