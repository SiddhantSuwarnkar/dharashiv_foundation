"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { useResolvedFileSrc } from "@/lib/useResolvedFileSrc";

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  src?: string;
  alt?: string;
  fallback?: string;
  size?: "sm" | "md" | "lg" | "xl";
}

export function Avatar({ className, src, alt, fallback, size = "md", ...props }: AvatarProps) {
  const sizeClasses = {
    sm: "h-8 w-8 text-xs",
    md: "h-10 w-10 text-sm",
    lg: "h-12 w-12 text-base",
    xl: "h-16 w-16 text-lg",
  };

  const { resolvedSrc, markFailed } = useResolvedFileSrc(src);

  return (
    <div
      className={cn(
        "relative flex shrink-0 overflow-hidden rounded-full bg-muted text-primary",
        sizeClasses[size],
        className
      )}
      {...props}
    >
      {resolvedSrc ? (
        <img
          src={resolvedSrc}
          alt={alt || "Avatar"}
          className="aspect-square h-full w-full object-cover"
          onError={markFailed}
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center font-medium">
          {fallback}
        </span>
      )}
    </div>
  );
}
