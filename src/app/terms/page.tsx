import type { Metadata } from "next";
import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Terms of Service governing membership and usage of the Dharashiv Foundation platform.",
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container mx-auto max-w-3xl px-4 pt-28 pb-14 space-y-6">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Terms of Service</h1>
        <p className="text-sm text-muted-foreground">Effective Date: December 2026</p>

        <section className="space-y-3 text-sm leading-relaxed text-foreground/90">
          <h2 className="text-lg font-semibold text-foreground">1. Community Membership &amp; Eligibility</h2>
          <p>
            Dharashiv Foundation connects members, students, professionals, freelancers, and business owners affiliated with Dharashiv.
            Members must provide accurate registration details and maintain only one active account.
          </p>

          <h2 className="text-lg font-semibold text-foreground pt-2">2. Acceptable Use</h2>
          <p>
            Members agree not to scrape directory data, impersonate other individuals or businesses, post fraudulent job listings or
            announcements, or misuse private member resumes and contact details shared within the network.
          </p>

          <h2 className="text-lg font-semibold text-foreground pt-2">3. Content &amp; Moderation</h2>
          <p>
            Foundation administrators reserve the right to suspend or reject accounts that violate community guidelines or compromise platform security.
          </p>

          <h2 className="text-lg font-semibold text-foreground pt-2">4. Privacy &amp; Data Rights</h2>
          <p>
            Personal profile data handling and visibility controls are governed by our{" "}
            <Link href="/privacy" className="text-primary underline">Privacy Policy</Link>.
          </p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
