export const siteConfig = {
  name: "SuperWalls",
  tagline: "Cleaner Homes, Happy Life",
  description:
    "SuperWalls cleaning and home-care products. Simple ordering, delivered to your door.",
  version: process.env.NEXT_PUBLIC_APP_VERSION ?? "0.1.0",
  // Public by design: it is visible in the page source of every shop page.
  gtmId: "GTM-N9769SMB",
} as const;
