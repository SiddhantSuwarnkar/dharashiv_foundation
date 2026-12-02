import type { NextConfig } from "next";

function safeOrigin(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).origin;
  } catch {
    return null;
  }
}

const nextConfig: NextConfig = {
  images: {
    qualities: [75, 90],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'i.pravatar.cc',
      },
      {
        protocol: 'https',
        hostname: 'ui-avatars.com',
      },
    ],
  },
  async headers() {
    const apiOrigin = safeOrigin(process.env.NEXT_PUBLIC_API_URL);
    const supabaseOrigin = safeOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL);
    const devLocalFallback = process.env.NODE_ENV !== "production" ? ["http://localhost:5000"] : [];
    const connectSources = [
      "'self'",
      "https://*.supabase.co",
      ...(apiOrigin ? [apiOrigin] : devLocalFallback),
      ...(supabaseOrigin ? [supabaseOrigin] : []),
    ].join(" ");
    const imgSources = [
      "'self'",
      "data:",
      "blob:",
      "https://images.unsplash.com",
      "https://i.pravatar.cc",
      "https://ui-avatars.com",
      "https://upload.wikimedia.org",
      "https://*.supabase.co",
      ...(apiOrigin ? [apiOrigin] : devLocalFallback),
    ].join(" ");

    const csp = [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      `img-src ${imgSources}`,
      "font-src 'self' data:",
      `connect-src ${connectSources}`,
    ].join("; ");

    const securityHeaders = [
      { key: "Content-Security-Policy", value: csp },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];
    if (process.env.NODE_ENV === "production") {
      securityHeaders.push({
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      });
    }
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/images/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
