"use client";

import { useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";

function subscribeNetwork(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getIsOfflineSnapshot(): boolean {
  return typeof window !== "undefined" ? !window.navigator.onLine : false;
}

export function NetworkStatusBanner() {
  const offline = useSyncExternalStore(
    subscribeNetwork,
    getIsOfflineSnapshot,
    () => false
  );

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-50 w-full bg-amber-600 text-white text-xs sm:text-sm font-medium px-4 py-2 flex items-center justify-center gap-2 shadow-sm"
    >
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>You appear to be offline. Some actions will resume automatically once your connection returns.</span>
    </div>
  );
}
