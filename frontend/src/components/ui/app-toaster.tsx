"use client";

import { Toaster } from "sonner";

export function AppToaster() {
  return (
    <Toaster
      theme="light"
      position="top-right"
      closeButton
      expand={false}
      richColors={false}
      duration={5000}
      toastOptions={{
        duration: 5000,
        unstyled: true,
        classNames: {
          toast: "sonner-premium-toast flex min-h-14 w-full items-start gap-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-3.5 text-[var(--text-primary)] shadow-[0_18px_50px_-24px_rgba(15,20,25,0.28)]",
          title: "text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]",
          description: "text-sm leading-5 text-[var(--text-secondary)]",
          icon: "mt-0.5",
          actionButton: "rounded-md border border-[var(--border-default)] bg-[var(--bg-base)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]",
          cancelButton: "rounded-md border border-[var(--border-default)] bg-[var(--bg-base)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)]",
          closeButton: "rounded-md border border-[var(--border-subtle)] bg-[var(--bg-base)] text-[var(--text-secondary)]",
          loader: "text-[var(--text-secondary)]",
          success: "border-l-4 border-l-[var(--color-success)] [--toast-progress-color:var(--color-success)]",
          error: "border-l-4 border-l-[var(--color-danger)] [--toast-progress-color:var(--color-danger)]",
          info: "border-l-4 border-l-[var(--color-brand-primary)] [--toast-progress-color:var(--color-brand-primary)]",
          warning: "border-l-4 border-l-[var(--color-warning)] [--toast-progress-color:var(--color-warning)]",
          default: "[--toast-progress-color:var(--color-brand-primary)]",
        },
      }}
    />
  );
}
