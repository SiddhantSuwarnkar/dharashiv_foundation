"use client";

import { useEffect, useState } from "react";
import { fetchAuthenticatedFileBlob } from "@/lib/api";

/**
 * Resolves either a public image URL or a protected `/api/files/...` backend path
 * into a browser-renderable image src with automatic error fallback.
 */
export function useResolvedFileSrc(src?: string | null) {
  const isAuthFile = Boolean(src && src.startsWith("/api/files/"));
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(
    src && !isAuthFile ? src : null
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setResolvedSrc(null);
      return;
    }
    if (!src.startsWith("/api/files/")) {
      setResolvedSrc(src);
      return;
    }

    let active = true;
    let objectUrl: string | null = null;
    setResolvedSrc(null);

    fetchAuthenticatedFileBlob(src).then((blob) => {
      if (!active) return;
      if (!blob) {
        setFailed(true);
        return;
      }
      objectUrl = URL.createObjectURL(blob);
      setResolvedSrc(objectUrl);
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  return {
    resolvedSrc: failed ? null : resolvedSrc,
    markFailed: () => setFailed(true),
  };
}
