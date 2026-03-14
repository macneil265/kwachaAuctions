"use client";

import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton-base", className)} aria-hidden="true" />;
}

export function AppSkeletonRow() {
  return (
    <div className="flex items-center gap-3 py-2">
      <Skeleton className="h-8 w-8 rounded-full" />
      <div className="flex-1 space-y-1">
        <Skeleton className="h-3 w-1/3 rounded-sm" />
        <Skeleton className="h-3 w-2/3 rounded-sm" />
      </div>
    </div>
  );
}

export function AdminSkeletonRow() {
  return (
    <div className="flex items-center gap-3 py-1.5">
      <Skeleton className="h-3 w-3 rounded-full" />
      <div className="flex-1 space-y-1">
        <Skeleton className="h-2.5 w-1/4 rounded-sm" />
        <Skeleton className="h-2.5 w-2/5 rounded-sm" />
      </div>
    </div>
  );
}

