"use client";

import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function UnavailableFeature({
  title,
  description,
  returnHref,
}: {
  title: string;
  description: string;
  returnHref: string;
}) {
  return <section className="mx-auto max-w-3xl rounded-2xl border bg-card p-8 text-center">
    <AlertCircle className="mx-auto h-10 w-10 text-muted-foreground" />
    <h1 className="mt-4 text-2xl font-bold">{title}</h1>
    <p className="mt-2 text-sm text-muted-foreground">{description}</p>
    <Button asChild className="mt-5"><Link href={returnHref}>Return to dashboard</Link></Button>
  </section>;
}
