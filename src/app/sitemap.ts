import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://dharashiv-foundation-chi.vercel.app";
  const lastModified = new Date();

  return [
    { url: `${siteUrl}/`, lastModified, changeFrequency: "weekly", priority: 1.0 },
    { url: `${siteUrl}/register`, lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/login`, lastModified, changeFrequency: "monthly", priority: 0.6 },
    { url: `${siteUrl}/terms`, lastModified, changeFrequency: "yearly", priority: 0.4 },
    { url: `${siteUrl}/privacy`, lastModified, changeFrequency: "yearly", priority: 0.4 },
  ];
}
