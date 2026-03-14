"use client";

import { cn } from "@/lib/utils";

type SpinnerProps = {
  label?: string;
  className?: string;
};

export function AppLoadingSpinner({ label = "Preparing marketplace" , className }: SpinnerProps) {
  return (
    <div className={cn("app-spinner-wrapper", className)}>
      <div className="app-spinner" aria-hidden="true" />
      <p className="app-spinner-label">{label}</p>
    </div>
  );
}

export function AdminLoadingSpinner({ label = "Loading admin workspace" , className }: SpinnerProps) {
  return (
    <div className={cn("admin-spinner-wrapper", className)}>
      <div className="admin-spinner" aria-hidden="true" />
      <p className="admin-spinner-label">{label}</p>
    </div>
  );
}

export function InlineSpinner({ className }: { className?: string }) {
  return <span className={cn("inline-spinner", className)} aria-hidden="true" />;
}
