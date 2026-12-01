import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://dharashiv-foundation-chi.vercel.app";
  const isStaging = process.env.VERCEL_ENV === "preview" || process.env.NEXT_PUBLIC_ALLOW_INDEXING === "false";

  if (isStaging) {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/login", "/register", "/terms", "/privacy"],
      disallow: ["/member/", "/admin/", "/dashboard/", "/student/", "/auth/"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
