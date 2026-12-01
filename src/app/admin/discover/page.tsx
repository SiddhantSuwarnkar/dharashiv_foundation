"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AdminDiscoverPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/admin");
  }, [router]);
  return null;
}
