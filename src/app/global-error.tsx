"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-[#FAF7F2] text-[#1A1614] px-4">
        <div className="max-w-md w-full rounded-2xl border border-[#EAE4DC] bg-white p-8 text-center shadow-sm space-y-4">
          <h1 className="text-xl font-semibold">Service Temporarily Interrupted</h1>
          <p className="text-sm text-[#6B6259]">
            An unexpected application error occurred. Please retry in a moment.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-full bg-[#FF6B00] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#E65100] cursor-pointer"
          >
            Reload Application
          </button>
        </div>
      </body>
    </html>
  );
}
