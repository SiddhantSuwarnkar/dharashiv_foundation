import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";
import { NetworkStatusBanner } from "@/components/shared/NetworkStatusBanner";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://dharashiv-foundation-chi.vercel.app";
const allowIndexing =
  process.env.VERCEL_ENV !== "preview" && process.env.NEXT_PUBLIC_ALLOW_INDEXING !== "false";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Dharashiv Foundation — Entrepreneur Network",
    template: "%s | Dharashiv Foundation",
  },
  description:
    "Dharashiv Foundation brings together students, professionals, entrepreneurs, businesses, and people from Dharashiv to build meaningful connections and opportunities.",
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: "/",
    siteName: "Dharashiv Foundation",
    title: "Dharashiv Foundation — Entrepreneur Network",
    description: "One community. One connection to Dharashiv. Endless possibilities.",
  },
  robots: {
    index: allowIndexing,
    follow: allowIndexing,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${jakarta.variable} h-full antialiased`}>
      <body suppressHydrationWarning className="min-h-full flex flex-col text-foreground">
        <NetworkStatusBanner />
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}
