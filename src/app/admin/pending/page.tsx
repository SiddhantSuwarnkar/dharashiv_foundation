"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function PendingMembersPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/admin/members");
  }, [router]);

  return null;
}
