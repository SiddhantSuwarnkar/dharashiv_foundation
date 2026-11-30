"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function MemberNetworkPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/member");
  }, [router]);
  return null;
}
