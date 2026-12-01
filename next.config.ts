import type { NextConfig } from "next";

type RemotePattern = NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]>[number];

// Catalog images come from Cloudflare R2 (public bucket domain, R2_PUBLIC_URL) and, for older uploads,
// the public Supabase Storage bucket "catalog". Only those locations may be optimised by next/image.
const remotePatterns: RemotePattern[] = [];

if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
  remotePatterns.push({
    protocol: "https",
    hostname: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname,
    pathname: "/storage/v1/object/public/catalog/**",
  });
}

const r2PublicUrl = process.env.R2_PUBLIC_URL?.trim();
if (r2PublicUrl) {
  let url: URL;
  try {
    url = new URL(r2PublicUrl);
  } catch {
    throw new Error("R2_PUBLIC_URL is not a valid URL (expected e.g. https://images.example.com).");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !local) throw new Error("R2_PUBLIC_URL must be an https URL.");
  remotePatterns.push({
    protocol: url.protocol === "http:" ? "http" : "https",
    hostname: url.hostname,
    ...(url.port ? { port: url.port } : {}),
    pathname: `${url.pathname.replace(/\/+$/, "")}/**`,
  });
}

const cloudinaryCloud = process.env.CLOUDINARY_CLOUD_NAME?.trim();
if (cloudinaryCloud) {
  remotePatterns.push({ protocol: "https", hostname: "res.cloudinary.com", pathname: `/${cloudinaryCloud}/image/upload/**` });
}

const nextConfig: NextConfig = {
  images: { remotePatterns },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
