import type { Metadata } from "next";
import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How Dharashiv Foundation collects, protects, and lets members control their data.",
  alternates: {
    canonical: "/privacy",
  },
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container mx-auto max-w-3xl px-4 pt-28 pb-14 space-y-6">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Privacy Policy</h1>
        <p className="text-sm text-muted-foreground">Effective Date: December 2026</p>

        <section className="space-y-3 text-sm leading-relaxed text-foreground/90">
          <h2 className="text-lg font-semibold text-foreground">1. Information We Collect</h2>
          <p>
            We collect registration details (name, city/taluka/district, category, optional professional, student, or business attributes,
            and uploaded profile photos or resumes) solely to power community networking, job applications, events, and personalized member recommendations.
          </p>

          <h2 className="text-lg font-semibold text-foreground pt-2">2. Visibility Controls &amp; Protection</h2>
          <p>
            You control directory visibility for your profile, email, phone, education, and professional details from your account settings.
            Resumes uploaded to profiles or job applications remain strictly private and accessible only to you and authorized administrators.
          </p>

          <h2 className="text-lg font-semibold text-foreground pt-2">3. Essential Cookies</h2>
          <p>
            We use essential session cookies via Supabase authentication strictly to maintain secure sign-in state. No third-party advertising trackers are used.
          </p>

          <h2 className="text-lg font-semibold text-foreground pt-2">4. Data Portability, Retention &amp; Erasure</h2>
          <p>
            Account profiles and uploaded documents are retained while your membership remains active, and immutable security audit logs
            (recording administrative status changes, data exports, and deletions) are retained without personal profile fields for compliance.
            Authenticated members can download a machine-readable JSON export or permanently erase their profile, connections, and uploaded
            files at any time from <strong>Settings → Data &amp; Privacy</strong> (backed by <code className="text-xs bg-muted px-1.5 py-0.5 rounded">/api/profile/me/export</code> and <code className="text-xs bg-muted px-1.5 py-0.5 rounded">DELETE /api/profile/me</code>).
            Authentication sessions and Google OAuth sign-in are processed by Supabase Auth under strict encryption.
            Please review our <Link href="/terms" className="text-primary underline">Terms of Service</Link> for community usage policies.
          </p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
